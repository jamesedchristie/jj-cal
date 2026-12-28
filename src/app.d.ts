// See https://svelte.dev/docs/kit/types#app.d.ts
/// <reference types="./worker-configuration" />
/// <reference types="@unplugin-pwa/core/info" />
import type { DrizzleClient } from '#lib/server/db/index.ts';
import type { Auth } from '#lib/server/auth.ts';

declare global {
	namespace App {
		// interface Error {}
		interface Locals {
			db: DrizzleClient;
			user: Auth['$Infer']['Session']['user'] | null;
			session: Auth['$Infer']['Session']['session'] | null;
		}
		// interface PageData {}
		// interface PageState {}
	}
}

export {};
