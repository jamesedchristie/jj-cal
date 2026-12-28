import { error } from '@sveltejs/kit';
import { form, getRequestEvent, query } from '$app/server';
import {
	getListAccess,
	getListSharesWithUsers,
	getUsersBasic,
	removeResourceShare,
	shareResource,
	updateResourceSharePermission
} from '#lib/server/db/queries.ts';
import type { Permission } from '#lib/server/db/schema.ts';
import { requireListAccess } from '#lib/server/list-access.ts';
import * as v from 'valibot';

const listIdField = v.pipe(v.string(), v.nonEmpty());

export const getShares = query(listIdField, async (listId) => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	await requireListAccess(locals.db, listId, locals.user.id);
	return getListSharesWithUsers(locals.db, listId);
});

/** All family members not already sharing this list (excludes the owner too). */
export const getShareableUsers = query(listIdField, async (listId) => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	await requireListAccess(locals.db, listId, locals.user.id);
	const [allUsers, existing] = await Promise.all([
		getUsersBasic(locals.db),
		getListSharesWithUsers(locals.db, listId)
	]);
	const excludedIds = new Set([locals.user.id, ...existing.map((s) => s.userId)]);
	return allUsers.filter((u) => !excludedIds.has(u.id));
});

export const addShare = form(
	v.object({
		list_id: listIdField,
		user_id: v.pipe(v.string(), v.nonEmpty()),
		permission: v.pipe(
			v.string(),
			v.picklist(['viewer', 'editor']),
			v.transform((v) => v as Permission)
		)
	}),
	async ({ list_id, user_id, permission }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const access = await getListAccess(locals.db, list_id, locals.user.id);
		if (access !== 'owner') error(403, 'Only the owner can manage sharing');
		await shareResource(locals.db, {
			resourceType: 'list',
			resourceId: list_id,
			userId: user_id,
			permission,
			createdById: locals.user.id
		});
		void getShares(list_id).refresh();
		void getShareableUsers(list_id).refresh();
	}
);

export const updateShare = form(
	v.object({
		list_id: listIdField,
		share_id: v.pipe(v.string(), v.nonEmpty()),
		permission: v.pipe(
			v.string(),
			v.picklist(['viewer', 'editor']),
			v.transform((v) => v as Permission)
		)
	}),
	async ({ list_id, share_id, permission }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const access = await getListAccess(locals.db, list_id, locals.user.id);
		if (access !== 'owner') error(403, 'Only the owner can manage sharing');
		await updateResourceSharePermission(locals.db, 'list', list_id, share_id, permission);
		void getShares(list_id).refresh();
	}
);

export const removeShare = form(
	v.object({ list_id: listIdField, share_id: v.pipe(v.string(), v.nonEmpty()) }),
	async ({ list_id, share_id }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const access = await getListAccess(locals.db, list_id, locals.user.id);
		if (access !== 'owner') error(403, 'Only the owner can manage sharing');
		await removeResourceShare(locals.db, 'list', list_id, share_id);
		void getShares(list_id).refresh();
		void getShareableUsers(list_id).refresh();
	}
);
