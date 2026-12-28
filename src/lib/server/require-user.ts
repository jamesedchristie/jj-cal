import { getRequestEvent } from '$app/server';
import { error } from '@sveltejs/kit';

/**
 * The signed-in user, or a 401. Every remote function must check for a user
 * itself: they can be called directly, without loading the page they belong to.
 */
export function requireUser() {
	const { locals } = getRequestEvent();
	if (!locals.user) error(401, 'Not authenticated');
	return locals.user;
}
