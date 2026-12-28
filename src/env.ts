import { defineEnvVars } from '@sveltejs/kit/env';

const optional = { schema: (value: string | undefined) => value };

// AUTH_SECRET is read from process.env in lib/server/auth.ts.
export const variables = defineEnvVars({
	DATABASE_URL: optional,
	SEED_ADMIN_USERNAME: optional,
	SEED_ADMIN_PASSWORD: optional
});
