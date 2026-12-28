import adapter from '@sveltejs/adapter-cloudflare';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { withPwa } from '@vite-pwa/sveltekit';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		// Includes the sveltekit() plugin: SvelteKit options first, then PWA options
		withPwa(
			{
				preprocess: vitePreprocess(),
				compilerOptions: { experimental: { async: true } },
				experimental: { remoteFunctions: true },
				adapter: adapter(),
				serviceWorker: { register: false },
				inspector: true
			},
			{
				registerType: 'autoUpdate',
				manifest: {
					name: 'JJ Cal',
					short_name: 'JJ Cal',
					description: 'Shared family planner — calendar, tasks, and lists',
					theme_color: '#3b82f6',
					background_color: '#ffffff',
					display: 'standalone',
					scope: '/',
					start_url: '/calendars',
					icons: [
						{ src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
						{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
						{ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
						{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }
					]
				},
				generateSW: {
					navigateFallback: null,
					cleanupOutdatedCaches: true,
					// Precache JS/CSS bundles and static assets
					globPatterns: ['client/**/*.{js,css,png,svg,webmanifest}'],
					// The plugin also looks for prerendered pages, and we have none
					globStrict: false,
					runtimeCaching: [
						{
							// Navigation (HTML): try network first, fall back to cache when offline
							urlPattern: ({ request }: { request: Request }) => request.mode === 'navigate',
							handler: 'NetworkFirst' as const,
							options: {
								cacheName: 'navigation',
								networkTimeoutSeconds: 5,
								expiration: { maxEntries: 32, maxAgeSeconds: 86400 }
							}
						},
						{
							// Same-origin GET requests (RPC queries, etc.): try network first so we
							// don't show stale data after a mutation; fall back to cache on patchy
							// or offline networks after a short timeout.
							urlPattern: ({ sameOrigin, request }: { sameOrigin: boolean; request: Request }) =>
								sameOrigin && request.method === 'GET',
							handler: 'NetworkFirst' as const,
							options: {
								cacheName: 'api-get',
								networkTimeoutSeconds: 3,
								expiration: { maxEntries: 64, maxAgeSeconds: 86400 }
							}
						}
					]
				}
			}
		)
	]
});
