import { building } from '$app/env';
import { DATABASE_URL, SEED_ADMIN_PASSWORD, SEED_ADMIN_USERNAME } from '$app/env/private';
import { createAuth } from '#lib/server/auth.ts';
import { getDb } from '#lib/server/db/index.ts';
import { maybeSeedAdmin } from '#lib/server/seed.ts';
import { redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { svelteKitHandler } from 'better-auth/svelte-kit';
import { env } from 'cloudflare:workers';

export const handle: Handle = async ({ event, resolve }) => {
	try {
		event.locals.db = getDb(env.DB, DATABASE_URL);
	} catch (e) {
		console.error('[hook] getDb failed:', e);
		throw e;
	}
	const auth = createAuth(event.locals.db);

	// On first boot (no users in DB), create the seed admin from env vars.
	// The check is cheap (COUNT query) and short-circuits once users exist.
	try {
		await maybeSeedAdmin(event.locals.db, auth, {
			SEED_ADMIN_USERNAME,
			SEED_ADMIN_PASSWORD
		});
	} catch (e) {
		console.error('[hook] maybeSeedAdmin failed:', e);
		throw e;
	}

	// Load the current session (DB-backed, no in-memory state).
	let session;
	try {
		session = await auth.api.getSession({ headers: event.request.headers });
	} catch (e) {
		console.error('[hook] getSession failed:', e);
		throw e;
	}

	// Treat soft-deleted users as unauthenticated.
	const user = session?.user && !session.user.deletedAt ? session.user : null;
	event.locals.user = user;
	event.locals.session = user ? session!.session : null;

	// Guard all app routes — unauthenticated users go to the login page. Remote function
	// calls are guarded whatever their path: it comes from a header the caller controls.
	const appPaths = ['/calendars', '/tasks', '/lists', '/profile', '/budget'];
	if (!user && (event.isRemoteRequest || appPaths.some((p) => event.url.pathname.startsWith(p)))) {
		redirect(303, '/');
	}
	// Admin routes: must be logged in AND be an admin.
	if (event.url.pathname.startsWith('/admin')) {
		if (!user) redirect(303, '/');
		if (!user.isAdmin) redirect(303, '/calendars');
		// /admin with no sub-path → redirect to the invites section.
		if (event.url.pathname === '/admin' || event.url.pathname === '/admin/') {
			redirect(303, '/admin/invites');
		}
	}

	// Route /api/auth/* requests to better-auth; pass everything else through.
	return svelteKitHandler({ auth, event, resolve, building });
};
