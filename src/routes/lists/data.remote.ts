import { form, getRequestEvent, query } from '$app/server';
import { createList, getListsWithCounts, reorderLists } from '#lib/server/db/queries.ts';
import type { ListType } from '#lib/server/db/schema.ts';
import * as v from 'valibot';

export const getLists = query(async () => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	return getListsWithCounts(locals.db, locals.user.id);
});

export const reorderListsCmd = form(
	v.object({ ids: v.pipe(v.string(), v.nonEmpty()) }),
	async ({ ids }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await reorderLists(locals.db, locals.user.id, ids.split(','));
		void getLists().refresh();
	}
);

export const newList = form(
	v.object({
		id: v.pipe(v.optional(v.string(), ''), v.transform((s) => s || null)),
		name: v.pipe(v.string(), v.nonEmpty()),
		type: v.pipe(
			v.string(),
			v.picklist(['todo', 'shopping', 'packing', 'custom']),
			v.transform((v) => v as ListType)
		)
	}),
	async ({ id, name, type }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await createList(locals.db, {
			id: id ?? crypto.randomUUID(),
			name: name.trim(),
			type,
			createdById: locals.user.id
		});
		void getLists().refresh();
	}
);
