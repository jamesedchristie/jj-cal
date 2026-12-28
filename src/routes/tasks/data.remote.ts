import { form, getRequestEvent, query } from '$app/server';
import {
	createListItem,
	deleteListItem,
	getOrCreatePrimaryList,
	getTaskItemsForUser,
	getTodoListsForUser,
	getUsersBasic,
	reorderListItems,
	setListItemCompleted,
	updateListItemText
} from '#lib/server/db/queries.ts';
import type { RecurrenceInterval } from '#lib/server/db/schema.ts';
import { requireItemEditor, requireListEditor } from '#lib/server/list-access.ts';
import { requireUser } from '#lib/server/require-user.ts';
import * as v from 'valibot';

const recurrenceField = v.pipe(
	v.optional(v.string(), ''),
	v.transform((s) => (s || null) as RecurrenceInterval | null)
);

/**
 * All todo-type lists the user can access — used for the list picker in the add form.
 * Ensures the user has at least a personal "My tasks" list via getOrCreatePrimaryList.
 */
export const getTodoLists = query(async () => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	// Ensure primary list exists before fetching
	await getOrCreatePrimaryList(locals.db, locals.user.id);
	return getTodoListsForUser(locals.db, locals.user.id);
});

/**
 * Task items across all accessible todo lists.
 * mode='mine' (default): items assigned to me or unassigned items I created.
 * mode='all':            every item in every accessible todo list.
 */
export const getTaskItems = query(v.picklist(['mine', 'all']), async (mode) => {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	await getOrCreatePrimaryList(locals.db, locals.user.id);
	return getTaskItemsForUser(locals.db, locals.user.id, mode);
});

export const getUsers = query(async () => {
	requireUser();
	const { locals } = getRequestEvent();
	return getUsersBasic(locals.db);
});

/**
 * FAB shortcut — adds an item to the user's primary todo list without
 * requiring the caller to know the list ID.
 */
export const addItemToPrimaryList = form(
	v.object({ text: v.pipe(v.string(), v.nonEmpty()) }),
	async ({ text }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const list = await getOrCreatePrimaryList(locals.db, locals.user.id);
		await createListItem(locals.db, {
			listId: list.id,
			text: text.trim(),
			createdById: locals.user.id,
			sortOrder: Date.now()
		});
		void getTaskItems('mine').refresh();
		void getTaskItems('all').refresh();
	}
);

export const addItem = form(
	v.object({
		id: v.pipe(v.optional(v.string(), ''), v.transform((s) => s || null)),
		list_id: v.pipe(v.string(), v.nonEmpty()),
		text: v.pipe(v.string(), v.nonEmpty()),
		due_date: v.pipe(
			v.optional(v.string(), ''),
			v.transform((s) => s || null)
		),
		assigned_to_id: v.pipe(
			v.optional(v.string(), ''),
			v.transform((s) => s || null)
		),
		recurrence_interval: recurrenceField
	}),
	async ({ id, list_id, text, due_date, assigned_to_id, recurrence_interval }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		await requireListEditor(locals.db, list_id, locals.user.id);
		await createListItem(locals.db, {
			id: id ?? undefined,
			listId: list_id,
			text: text.trim(),
			createdById: locals.user.id,
			sortOrder: Date.now(),
			dueDate: due_date,
			assignedToId: assigned_to_id,
			recurrenceInterval: recurrence_interval
		});
		void getTaskItems('mine').refresh();
		void getTaskItems('all').refresh();
	}
);

export const editItem = form(
	v.object({
		id: v.pipe(v.string(), v.nonEmpty()),
		text: v.pipe(v.string(), v.nonEmpty())
	}),
	async ({ id, text }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const listId = await requireItemEditor(locals.db, id, locals.user.id);
		if (listId) await updateListItemText(locals.db, listId, id, text.trim());
		void getTaskItems('mine').refresh();
		void getTaskItems('all').refresh();
	}
);

export const toggleItem = form(
	v.object({
		id: v.pipe(v.string(), v.nonEmpty()),
		completed: v.pipe(
			v.string(),
			v.transform((val) => val === 'true')
		)
	}),
	async ({ id, completed }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const listId = await requireItemEditor(locals.db, id, locals.user.id);
		if (listId) await setListItemCompleted(locals.db, listId, id, completed);
		void getTaskItems('mine').refresh();
		void getTaskItems('all').refresh();
	}
);

export const removeItem = form(
	v.object({ id: v.pipe(v.string(), v.nonEmpty()) }),
	async ({ id }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		const listId = await requireItemEditor(locals.db, id, locals.user.id);
		if (listId) await deleteListItem(locals.db, listId, id);
		void getTaskItems('mine').refresh();
		void getTaskItems('all').refresh();
	}
);

export const reorderItems = form(
	v.object({ ids: v.pipe(v.string(), v.nonEmpty()) }),
	async ({ ids }) => {
		const { locals } = getRequestEvent();
		if (!locals.user) throw 'Not authenticated';
		// The view mixes lists, and dragging one task submits all of them. Reorder
		// what the user may edit and leave the rest, rather than reject the drag.
		const lists = await getTodoListsForUser(locals.db, locals.user.id);
		const editable = lists.filter((l) => l.role !== 'viewer').map((l) => l.id);
		await reorderListItems(locals.db, editable, ids.split(','));
		void getTaskItems('mine').refresh();
		void getTaskItems('all').refresh();
	}
);
