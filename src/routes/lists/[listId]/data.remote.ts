import { error } from '@sveltejs/kit';
import { form, getRequestEvent, query } from '$app/server';
import { remembersOrder } from '#lib/item-order.ts';
import {
	createListItem,
	deleteListItem,
	getListAccess,
	getListItems,
	getListWithAccess,
	getUsersBasic,
	moveItemToRememberedSpot,
	rememberItemOrder,
	reorderListItems,
	setListItemCompleted,
	updateListItemText,
	updateListName
} from '#lib/server/db/queries.ts';
import type { RecurrenceInterval } from '#lib/server/db/schema.ts';
import { requireListEditor } from '#lib/server/list-access.ts';
import { requireUser } from '#lib/server/require-user.ts';
import * as v from 'valibot';

const recurrenceField = v.pipe(
	v.optional(v.string(), ''),
	v.transform((s) => (s || null) as RecurrenceInterval | null)
);

const listIdArg = v.pipe(v.string(), v.nonEmpty());

export const getList = query(listIdArg, async (listId) => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	const list = await getListWithAccess(locals.db, listId, locals.user.id);
	if (!list) error(404, 'List not found');
	return list;
});

export const getItems = query(listIdArg, async (listId) => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	// Verify access before returning items
	const access = await getListAccess(locals.db, listId, locals.user.id);
	if (!access) error(403, 'Access denied');
	return getListItems(locals.db, listId);
});

// Separate from getList because it's refreshed on every reorder. The page awaits
// getList, and refreshing that alongside getItems renders the two out of step.
export const getItemOrder = query(listIdArg, async (listId) => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	const list = await getListWithAccess(locals.db, listId, locals.user.id);
	if (!list) error(404, 'List not found');
	return remembersOrder(list.type) ? list.itemOrder : null;
});

export const getUsers = query(async () => {
	requireUser();
	const { locals } = getRequestEvent();
	return getUsersBasic(locals.db);
});

export const addItem = form(
	v.object({
		id: v.pipe(v.optional(v.string(), ''), v.transform((s) => s || null)),
		list_id: v.pipe(v.string(), v.nonEmpty()),
		text: v.pipe(v.string(), v.nonEmpty()),
		due_date: v.pipe(v.optional(v.string(), ''), v.transform((s) => s || null)),
		assigned_to_id: v.pipe(v.optional(v.string(), ''), v.transform((s) => s || null)),
		recurrence_interval: recurrenceField
	}),
	async ({ id, list_id, text, due_date, assigned_to_id, recurrence_interval }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		const item = await createListItem(locals.db, {
			id: id ?? undefined,
			listId: list_id,
			text: text.trim(),
			createdById: locals.user.id,
			sortOrder: Date.now(),
			dueDate: due_date,
			assignedToId: assigned_to_id,
			recurrenceInterval: recurrence_interval
		});
		await moveItemToRememberedSpot(locals.db, list_id, item.id);
		void getItems(list_id).refresh();
	}
);

export const editItem = form(
	v.object({
		id: v.pipe(v.string(), v.nonEmpty()),
		list_id: v.pipe(v.string(), v.nonEmpty()),
		text: v.pipe(v.string(), v.nonEmpty())
	}),
	async ({ id, list_id, text }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		await updateListItemText(locals.db, list_id, id, text.trim());
		void getItems(list_id).refresh();
	}
);

export const renameList = form(
	v.object({
		list_id: v.pipe(v.string(), v.nonEmpty()),
		name: v.pipe(v.string(), v.nonEmpty())
	}),
	async ({ list_id, name }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		await updateListName(locals.db, list_id, name.trim());
		void getList(list_id).refresh();
	}
);

export const toggleItem = form(
	v.object({
		id: v.pipe(v.string(), v.nonEmpty()),
		list_id: v.pipe(v.string(), v.nonEmpty()),
		completed: v.pipe(v.string(), v.transform((val) => val === 'true'))
	}),
	async ({ id, list_id, completed }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		await setListItemCompleted(locals.db, list_id, id, completed);
		if (!completed) await moveItemToRememberedSpot(locals.db, list_id, id);
		void getItems(list_id).refresh();
	}
);

export const removeItem = form(
	v.object({
		id: v.pipe(v.string(), v.nonEmpty()),
		list_id: v.pipe(v.string(), v.nonEmpty())
	}),
	async ({ id, list_id }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		await deleteListItem(locals.db, list_id, id);
		void getItems(list_id).refresh();
	}
);

export const reorderItems = form(
	v.object({
		list_id: v.pipe(v.string(), v.nonEmpty()),
		ids: v.pipe(v.string(), v.nonEmpty())
	}),
	async ({ list_id, ids }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		const orderedIds = ids.split(',');
		await reorderListItems(locals.db, [list_id], orderedIds);
		await rememberItemOrder(locals.db, list_id, orderedIds);
		void getItems(list_id).refresh();
		void getItemOrder(list_id).refresh();
	}
);
