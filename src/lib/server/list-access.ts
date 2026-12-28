/**
 * Permission guards for list mutations. Every handler that writes to a list or
 * its items must go through one of these: the IDs come from the client, so
 * neither "signed in" nor "the page showed it" proves access.
 */

import { error } from '@sveltejs/kit';
import type { DrizzleClient } from './db';
import { getListAccess, getListIdForItem } from './db/queries';

export async function requireListAccess(db: DrizzleClient, listId: string, userId: string) {
	if (!(await getListAccess(db, listId, userId))) error(403, 'Access denied');
}

export async function requireListEditor(db: DrizzleClient, listId: string, userId: string) {
	const access = await getListAccess(db, listId, userId);
	if (!access) error(403, 'Access denied');
	if (access === 'viewer') error(403, 'Editor access required');
}

/**
 * Checks access on the list that actually owns the item, and returns that
 * list's ID. Returns null if the item no longer exists, so an offline write
 * replayed after someone else deleted the item is a no-op rather than a failure.
 */
export async function requireItemEditor(
	db: DrizzleClient,
	itemId: string,
	userId: string
): Promise<string | null> {
	const listId = await getListIdForItem(db, itemId);
	if (listId === null) return null;
	await requireListEditor(db, listId, userId);
	return listId;
}
