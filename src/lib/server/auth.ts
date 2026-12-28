/**
 * Thin wrapper around better-auth.
 *
 * Nothing outside this module should import from 'better-auth' directly.
 * This gives us an escape hatch if the library becomes painful to maintain.
 *
 * createAuth() accepts a Drizzle client so it works in both Workers (D1) and
 * local dev (libSQL). Call it once per request from hooks.server.ts.
 */
import { dev } from '$app/env';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { username } from 'better-auth/plugins';
import type { DrizzleClient } from './db';
import { isInviteUsable } from './db/queries';
import { accountsTable, sessionsTable, usersTable, verificationsTable } from './db/schema';

export function createAuth(db: DrizzleClient) {
	// better-auth falls back to a publicly known secret, which would let anyone forge a login
	if (!dev && !process.env.AUTH_SECRET) throw new Error('AUTH_SECRET is not set');

	return betterAuth({
		secret: process.env.AUTH_SECRET,

		// On by default only when NODE_ENV is "production" at runtime, and nothing sets
		// that on Cloudflare.
		rateLimit: { enabled: !dev },
		advanced: {
			// Set by Cloudflare and can't be faked. Without a trusted IP, everyone
			// shares one rate limit.
			ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] }
		},

		database: drizzleAdapter(db, {
			provider: 'sqlite',
			// Map better-auth model names → our Drizzle table objects.
			// better-auth looks up schema['user'], schema['session'], etc.
			schema: {
				user: usersTable,
				session: sessionsTable,
				account: accountsTable,
				verification: verificationsTable
			}
		}),

		plugins: [
			username({
				minUsernameLength: 2,
				maxUsernameLength: 50
			})
		],

		// Email/password is the credential mechanism; the username plugin
		// overrides the sign-in path to accept username instead of email.
		emailAndPassword: {
			enabled: true,
			// No email verification — we have no email transport.
			requireEmailVerification: false,
			autoSignIn: true
		},

		hooks: {
			// Joining needs a live invite. Only calls made by our own code (seeding the
			// first admin) have no request.
			before: createAuthMiddleware(async (ctx) => {
				if (ctx.path !== '/sign-up/email' || !ctx.request) return;
				const token = ctx.request.headers.get('x-invite-token');
				if (!token || !(await isInviteUsable(db, token))) {
					throw new APIError('FORBIDDEN', {
						message: 'You need a valid invite link to create an account'
					});
				}
			})
		},

		// Declare app-level custom fields so better-auth includes them in the
		// session user object and validates them on create/update.
		user: {
			additionalFields: {
				isAdmin: {
					type: 'boolean',
					required: false,
					defaultValue: false,
					input: false // not settable by the user themselves
				},
				deletedAt: {
					type: 'date',
					required: false,
					input: false
				},
				// jj-cal-aovo: profile fields
				displayName: {
					type: 'string',
					required: false,
					input: true
				},
				colour: {
					// CSS variable suffix, e.g. "family-3" → var(--color-family-3)
					type: 'string',
					required: false,
					input: true
				}
			}
		},

		session: {
			// Rolling sessions: 1 year hard cap, refresh window 24 h.
			expiresIn: 60 * 60 * 24 * 365,
			updateAge: 60 * 60 * 24,
			// No in-memory cookie cache — Workers have no persistent process state.
			cookieCache: { enabled: false }
		},

		baseURL: {
			allowedHosts: [
				'localhost:5173',
				'localhost:5174',
				'http://192.168.1.103:5173',
				'jj-cal.james-ed-christie1.workers.dev'
			],
			protocol: process.env.NODE_ENV === 'production' ? 'https' : 'http',
			fallback:
				process.env.NODE_ENV === 'production'
					? 'https://jj-cal.james-ed-christie1.workers.dev'
					: 'http://localhost:5173'
		}
	});
}

export type Auth = ReturnType<typeof createAuth>;
