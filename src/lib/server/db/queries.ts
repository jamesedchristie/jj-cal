import { itemKey, learnOrder, rememberedIndex, remembersOrder } from '#lib/item-order.ts';
import { isEffectivelyComplete } from '#lib/recurrence.ts';
import { and, asc, count, desc, eq, gte, gt, inArray, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { Temporal } from 'temporal-polyfill';
import { type DrizzleClient } from '.';
import {
	budgetItemsTable,
	budgetsTable,
	calendarsTable,
	eventsTable,
	expensesTable,
	invitesTable,
	listItemsTable,
	listsTable,
	mealPlanDinnersTable,
	mealPlansTable,
	mealsTable,
	type BudgetFrequency,
	type BudgetItemType,
	type EventRecurrenceRule,
	type ListType,
	type Permission,
	type RecurrenceInterval,
	type ResourceType,
	resourceSharesTable,
	usersTable
} from './schema';

// ---------------------------------------------------------------------------
// User management is now handled by better-auth. These helpers have been
// removed: getUserByToken, getUserByName, setUserToken, createUser.
// ---------------------------------------------------------------------------

// jj-cal-4v2c / jj-cal-85er: fetch user display fields for colour-coding and assignee picker
export async function getUsersBasic(db: DrizzleClient) {
	const rows = await db.select().from(usersTable);
	return rows.map((u) => ({
		id: u.id,
		name: u.name,
		displayName: u.displayName,
		colour: u.colour
	}));
}

// jj-cal-4rop: invite system

export async function createInvite(
	db: DrizzleClient,
	input: { id: string; token: string; createdById: string; createdAt: Date; expiresAt: Date }
) {
	const { id, token, createdById, createdAt, expiresAt } = input;
	const rows = await db
		.insert(invitesTable)
		.values({ id, token, createdById, createdAt, expiresAt })
		.returning();
	return rows[0];
}

export async function getAllInvites(db: DrizzleClient) {
	return db.select().from(invitesTable).orderBy(desc(invitesTable.createdAt));
}

export async function getInviteByToken(db: DrizzleClient, token: string) {
	const rows = await db.select().from(invitesTable).where(eq(invitesTable.token, token));
	return rows[0] ?? null;
}

export async function isInviteUsable(db: DrizzleClient, token: string) {
	const invite = await getInviteByToken(db, token);
	return !!invite && !invite.revokedAt && invite.expiresAt > new Date();
}

export async function revokeInvite(db: DrizzleClient, id: string) {
	await db
		.update(invitesTable)
		.set({ revokedAt: new Date() })
		.where(eq(invitesTable.id, id));
}

export async function createCalendar(
	db: DrizzleClient,
	input: { name: string; slug: string; created_by_name: string; created_by_id: string }
) {
	const { name, slug, created_by_name, created_by_id } = input;
	// Auto-assign a colour from the family palette based on how many calendars exist.
	const existing = await db.select({ id: calendarsTable.id }).from(calendarsTable);
	const colour = `family-${(existing.length % 8) + 1}`;
	const calendar = await db
		.insert(calendarsTable)
		.values({ name, slug, created_by_name, created_by_id, colour })
		.returning();
	return calendar[0];
}

export async function getAllCalendars(db: DrizzleClient) {
	const calendars = await db.select().from(calendarsTable);
	return calendars;
}

export async function getCalendarBySlug(db: DrizzleClient, slug: string) {
	const calendar = await db.select().from(calendarsTable).where(eq(calendarsTable.slug, slug));
	return calendar[0] ?? null;
}

const RECURRENCE_STEP: Record<EventRecurrenceRule, Temporal.DurationLike> = {
	daily: { days: 1 },
	weekly: { weeks: 1 },
	fortnightly: { weeks: 2 },
	monthly: { months: 1 },
	yearly: { years: 1 }
};

/**
 * Generate all occurrence timestamps from baseTime up to (and including) endsOnMs.
 * Steps in Sydney time so occurrences stay on the same day across daylight saving.
 */
function generateAllOccurrences(
	baseTime: number,
	rule: EventRecurrenceRule,
	endsOnMs: number
): number[] {
	const MAX_OCCURRENCES = 500;
	const base = Temporal.Instant.fromEpochMilliseconds(baseTime).toZonedDateTimeISO(
		'Australia/Sydney'
	);
	const [unit, step] = Object.entries(RECURRENCE_STEP[rule])[0];
	const occurrences: number[] = [];
	for (let i = 0; i < MAX_OCCURRENCES; i++) {
		// Always from the base, so monthly from the 31st doesn't drift to the 28th.
		const t = base.add({ [unit]: step * i }).epochMilliseconds;
		if (t > endsOnMs) break;
		occurrences.push(t);
	}
	return occurrences;
}

export async function createEvent(
	db: DrizzleClient,
	input: {
		calendarSlug: string;
		calendarId: number;
		datetime: number;
		text: string;
		created_by_name: string;
		created_by_id: string;
		recurrenceRule?: EventRecurrenceRule | null;
		recurrenceEndsOn?: string | null;
	}
) {
	const { calendarSlug, calendarId, datetime, text, created_by_name, created_by_id, recurrenceRule, recurrenceEndsOn } = input;

	if (!recurrenceRule) {
		// One-off event
		const rows = await db
			.insert(eventsTable)
			.values({ calendar_id: calendarId, calendar_slug: calendarSlug, datetime, text, created_by_name, created_by_id })
			.returning();
		return rows;
	}

	// Recurring: expand all occurrences upfront and store each as its own row
	const TWO_YEARS_MS = 2 * 365 * 24 * 60 * 60 * 1000;
	const endsOnMs = recurrenceEndsOn
		? new Date(recurrenceEndsOn + 'T23:59:59').getTime()
		: datetime + TWO_YEARS_MS;

	const occurrences = generateAllOccurrences(datetime, recurrenceRule, endsOnMs);
	if (occurrences.length === 0) return [];

	const recurrenceGroupId = crypto.randomUUID();
	const values = occurrences.map((dt) => ({
		calendar_id: calendarId,
		calendar_slug: calendarSlug,
		datetime: dt,
		text,
		created_by_name,
		created_by_id,
		recurrenceGroupId
	}));

	// D1 allows 100 bound parameters per statement, so insert in chunks. Batched so
	// a series is saved in full or not at all.
	const ROWS_PER_INSERT = Math.floor(100 / Object.keys(values[0]).length);
	const inserts = [];
	for (let i = 0; i < values.length; i += ROWS_PER_INSERT) {
		inserts.push(
			db
				.insert(eventsTable)
				.values(values.slice(i, i + ROWS_PER_INSERT))
				.returning()
		);
	}
	const [first, ...rest] = inserts;
	return (await db.batch([first, ...rest])).flat();
}

export async function updateEventText(db: DrizzleClient, id: number, text: string) {
	const event = await db
		.update(eventsTable)
		.set({ text })
		.where(eq(eventsTable.id, id))
		.returning();
	return event[0];
}

export async function deleteEvent(db: DrizzleClient, id: number) {
	await db.delete(eventsTable).where(eq(eventsTable.id, id));
	return true;
}

// jj-cal-o6bu / jj-cal-m3vk: lists + list items
// jj-cal-p8qn: ACL enforcement

export async function createList(
	db: DrizzleClient,
	input: { id: string; name: string; type: ListType; createdById: string }
) {
	const rows = await db
		.insert(listsTable)
		.values({ ...input, createdAt: new Date() })
		.returning();
	return rows[0];
}

/**
 * Return the first todo-type list for the user, creating a "My tasks" list if
 * none exists yet (new users who never had any todos won't have one after the
 * migration).
 */
export async function getOrCreatePrimaryList(db: DrizzleClient, userId: string) {
	const existing = await db
		.select()
		.from(listsTable)
		.where(and(eq(listsTable.createdById, userId), eq(listsTable.type, 'todo')))
		.orderBy(asc(listsTable.createdAt))
		.limit(1);

	if (existing[0]) return existing[0];

	const rows = await db
		.insert(listsTable)
		.values({
			id: crypto.randomUUID(),
			name: 'My tasks',
			type: 'todo',
			createdById: userId,
			createdAt: new Date()
		})
		.returning();
	return rows[0];
}

/**
 * Returns 'owner' | 'editor' | 'viewer' for the given user+list, or null if
 * the user has no access at all. Owner access is implicit (createdById match);
 * editor/viewer come from resource_shares.
 */
export async function getListAccess(
	db: DrizzleClient,
	listId: string,
	userId: string
): Promise<'owner' | 'editor' | 'viewer' | null> {
	const list = await db
		.select({ createdById: listsTable.createdById })
		.from(listsTable)
		.where(eq(listsTable.id, listId))
		.limit(1);

	if (!list[0]) return null;
	if (list[0].createdById === userId) return 'owner';

	const share = await db
		.select({ permission: resourceSharesTable.permission })
		.from(resourceSharesTable)
		.where(
			and(
				eq(resourceSharesTable.resourceType, 'list'),
				eq(resourceSharesTable.resourceId, listId),
				eq(resourceSharesTable.userId, userId)
			)
		)
		.limit(1);

	if (!share[0]) return null;
	return share[0].permission as 'editor' | 'viewer';
}

/**
 * Fetch a list and attach the requesting user's access role. Returns null if
 * the list doesn't exist or the user has no access.
 */
export async function getListWithAccess(db: DrizzleClient, listId: string, userId: string) {
	const role = await getListAccess(db, listId, userId);
	if (!role) return null;

	const rows = await db
		.select()
		.from(listsTable)
		.where(eq(listsTable.id, listId))
		.limit(1);

	return rows[0] ? { ...rows[0], role } : null;
}

/**
 * All lists the user can see: owned lists + lists shared with them. Each entry
 * includes an `incompleteCount` and a `role` field.
 */
export async function getListsWithCounts(db: DrizzleClient, userId: string) {
	// Owned lists
	const owned = await db
		.select()
		.from(listsTable)
		.where(eq(listsTable.createdById, userId))
		.orderBy(asc(listsTable.sortOrder), asc(listsTable.createdAt));

	// Shares granted to this user for lists they don't own
	const shares = await db
		.select({ resourceId: resourceSharesTable.resourceId, permission: resourceSharesTable.permission })
		.from(resourceSharesTable)
		.where(
			and(
				eq(resourceSharesTable.resourceType, 'list'),
				eq(resourceSharesTable.userId, userId)
			)
		);

	const sharedIds = shares.map((s) => s.resourceId);
	const sharedLists =
		sharedIds.length > 0
			? await db.select().from(listsTable).where(inArray(listsTable.id, sharedIds))
			: [];

	const sharePermMap = new Map(shares.map((s) => [s.resourceId, s.permission as Permission]));

	const all = [
		...owned.map((l) => ({ ...l, role: 'owner' as const })),
		...sharedLists.map((l) => ({ ...l, role: sharePermMap.get(l.id)! }))
	];

	if (all.length === 0) return [];

	const counts = await db
		.select({ listId: listItemsTable.listId, n: count() })
		.from(listItemsTable)
		.where(
			and(
				inArray(listItemsTable.listId, all.map((l) => l.id)),
				eq(listItemsTable.completed, false)
			)
		)
		.groupBy(listItemsTable.listId);

	const countMap = new Map(counts.map((c) => [c.listId, c.n]));
	return all.map((l) => ({ ...l, incompleteCount: countMap.get(l.id) ?? 0 }));
}

// jj-cal-p8qn: ACL management (used by future sharing UI)

export async function shareResource(
	db: DrizzleClient,
	input: {
		resourceType: ResourceType;
		resourceId: string;
		userId: string;
		permission: Permission;
		createdById: string;
	}
) {
	const existing = await db
		.select({ id: resourceSharesTable.id })
		.from(resourceSharesTable)
		.where(
			and(
				eq(resourceSharesTable.resourceType, input.resourceType),
				eq(resourceSharesTable.resourceId, input.resourceId),
				eq(resourceSharesTable.userId, input.userId)
			)
		)
		.limit(1);

	if (existing[0]) {
		await db
			.update(resourceSharesTable)
			.set({ permission: input.permission })
			.where(eq(resourceSharesTable.id, existing[0].id));
		return existing[0].id;
	}

	const rows = await db
		.insert(resourceSharesTable)
		.values({ ...input, id: crypto.randomUUID(), createdAt: new Date() })
		.returning({ id: resourceSharesTable.id });
	return rows[0].id;
}

/** Matches a share only if it belongs to the resource the caller was checked against. */
const shareOfResource = (resourceType: ResourceType, resourceId: string, shareId: string) =>
	and(
		eq(resourceSharesTable.id, shareId),
		eq(resourceSharesTable.resourceType, resourceType),
		eq(resourceSharesTable.resourceId, resourceId)
	);

export async function updateResourceSharePermission(
	db: DrizzleClient,
	resourceType: ResourceType,
	resourceId: string,
	shareId: string,
	permission: Permission
) {
	await db
		.update(resourceSharesTable)
		.set({ permission })
		.where(shareOfResource(resourceType, resourceId, shareId));
}

export async function removeResourceShare(
	db: DrizzleClient,
	resourceType: ResourceType,
	resourceId: string,
	shareId: string
) {
	await db
		.delete(resourceSharesTable)
		.where(shareOfResource(resourceType, resourceId, shareId));
}

export async function getResourceSharesForResource(
	db: DrizzleClient,
	resourceType: ResourceType,
	resourceId: string
) {
	return db
		.select()
		.from(resourceSharesTable)
		.where(
			and(
				eq(resourceSharesTable.resourceType, resourceType),
				eq(resourceSharesTable.resourceId, resourceId)
			)
		);
}

/**
 * Returns shares for a list with user display info joined in.
 * Used by the sharing UI to show avatars and names.
 */
export async function getListSharesWithUsers(db: DrizzleClient, listId: string) {
	return db
		.select({
			shareId: resourceSharesTable.id,
			permission: resourceSharesTable.permission,
			userId: usersTable.id,
			name: usersTable.name,
			displayName: usersTable.displayName,
			colour: usersTable.colour
		})
		.from(resourceSharesTable)
		.innerJoin(usersTable, eq(resourceSharesTable.userId, usersTable.id))
		.where(
			and(
				eq(resourceSharesTable.resourceType, 'list'),
				eq(resourceSharesTable.resourceId, listId)
			)
		);
}

export async function getListItems(db: DrizzleClient, listId: string) {
	return db
		.select()
		.from(listItemsTable)
		.where(eq(listItemsTable.listId, listId))
		.orderBy(asc(listItemsTable.sortOrder), asc(listItemsTable.createdAt));
}

export async function createListItem(
	db: DrizzleClient,
	input: {
		id?: string;
		listId: string;
		text: string;
		createdById: string;
		sortOrder: number;
		dueDate?: string | null;
		assignedToId?: string | null;
		recurrenceInterval?: RecurrenceInterval | null;
	}
) {
	const { id: maybeId, ...rest } = input;
	const rows = await db
		.insert(listItemsTable)
		.values({ ...rest, id: maybeId ?? crypto.randomUUID(), createdAt: new Date() })
		.returning();
	return rows[0];
}

export async function getListIdForItem(db: DrizzleClient, itemId: string): Promise<string | null> {
	const rows = await db
		.select({ listId: listItemsTable.listId })
		.from(listItemsTable)
		.where(eq(listItemsTable.id, itemId))
		.limit(1);
	return rows[0]?.listId ?? null;
}

// Item writes take the list the caller has checked access to, and only match
// items in it. An item ID from any other list does nothing.
const itemInList = (id: string, listId: string) =>
	and(eq(listItemsTable.id, id), eq(listItemsTable.listId, listId));

export async function updateListItemText(
	db: DrizzleClient,
	listId: string,
	id: string,
	text: string
) {
	await db.update(listItemsTable).set({ text }).where(itemInList(id, listId));
}

export async function updateListName(db: DrizzleClient, id: string, name: string) {
	await db.update(listsTable).set({ name }).where(eq(listsTable.id, id));
}

export async function reorderListItems(
	db: DrizzleClient,
	listIds: string[],
	orderedIds: string[]
) {
	// One statement rather than one per item: this also runs on every add, and D1
	// caps both queries per request and bound parameters per query.
	const ids = JSON.stringify(orderedIds);
	const lists = JSON.stringify(listIds);
	await db.run(sql`
		UPDATE list_item
		SET sort_order = (SELECT key FROM json_each(${ids}) WHERE value = list_item.id)
		WHERE id IN (SELECT value FROM json_each(${ids}))
			AND list_id IN (SELECT value FROM json_each(${lists}))
	`);
}

/** jj-cal-k3sr: learn from a manual reorder so re-added items land in the same spot. */
export async function rememberItemOrder(db: DrizzleClient, listId: string, orderedIds: string[]) {
	const [[list], items] = await Promise.all([
		db.select().from(listsTable).where(eq(listsTable.id, listId)).limit(1),
		getListItems(db, listId)
	]);
	if (!list || !remembersOrder(list.type)) return;

	const textById = new Map(items.map((i) => [i.id, i.text]));
	const texts = orderedIds.flatMap((id) => textById.get(id) ?? []);
	await db
		.update(listsTable)
		.set({ itemOrder: learnOrder(list.itemOrder, texts) })
		.where(eq(listsTable.id, listId));
}

/**
 * jj-cal-k3sr: move a newly added (or un-ticked) item to its remembered spot.
 * Does nothing if the list has no memory of it.
 */
export async function moveItemToRememberedSpot(db: DrizzleClient, listId: string, itemId: string) {
	const [[list], items] = await Promise.all([
		db.select().from(listsTable).where(eq(listsTable.id, listId)).limit(1),
		getListItems(db, listId)
	]);
	const item = items.find((i) => i.id === itemId);
	if (!list || !item || !remembersOrder(list.type)) return;

	const others = items.filter((i) => i.id !== itemId && !isEffectivelyComplete(i));
	const index = rememberedIndex(
		others.map((i) => i.text),
		item.text,
		list.itemOrder
	);
	if (index === null) return;
	await reorderListItems(
		db,
		[listId],
		others.toSpliced(index, 0, item).map((i) => i.id)
	);
}

/**
 * jj-cal-gr8i: put a batch of named items on a list, each in its remembered
 * spot. Names already showing on the list are skipped, and a completed item with
 * the same name is un-ticked rather than duplicated. Returns how many were added.
 */
export async function addNamesToList(
	db: DrizzleClient,
	input: { listId: string; names: string[]; userId: string }
): Promise<number> {
	const { listId, names, userId } = input;
	const [[list], items] = await Promise.all([
		db.select().from(listsTable).where(eq(listsTable.id, listId)).limit(1),
		getListItems(db, listId)
	]);
	if (!list) return 0;
	const order = remembersOrder(list.type) ? list.itemOrder : null;

	const showing: { id: string; text: string }[] = items.filter((i) => !isEffectivelyComplete(i));
	const taken = new Set(showing.map((i) => itemKey(i.text)));
	const completed = new Map(
		items
			.filter(isEffectivelyComplete)
			.sort((a, b) => (a.completedAt?.getTime() ?? 0) - (b.completedAt?.getTime() ?? 0))
			.map((i) => [itemKey(i.text), i])
	);

	const reviveIds: string[] = [];
	const created: { id: string; text: string }[] = [];
	for (const name of names) {
		const text = name.trim();
		const key = itemKey(text);
		if (!key || taken.has(key)) continue;
		taken.add(key);

		let item: { id: string; text: string } | undefined = completed.get(key);
		if (item) {
			reviveIds.push(item.id);
		} else {
			item = { id: crypto.randomUUID(), text };
			created.push(item);
		}
		const index = rememberedIndex(
			showing.map((i) => i.text),
			text,
			order
		);
		showing.splice(index ?? showing.length, 0, item);
	}
	if (reviveIds.length + created.length === 0) return 0;

	// D1 allows 100 bound parameters per statement, so insert in small batches.
	const now = new Date();
	for (let i = 0; i < created.length; i += 8) {
		await db.insert(listItemsTable).values(
			created.slice(i, i + 8).map((item) => ({
				...item,
				listId,
				createdById: userId,
				createdAt: now
			}))
		);
	}
	if (reviveIds.length > 0) {
		await db.run(sql`
			UPDATE list_item SET completed = 0, completed_at = NULL
			WHERE list_id = ${listId}
				AND id IN (SELECT value FROM json_each(${JSON.stringify(reviveIds)}))
		`);
	}
	await reorderListItems(
		db,
		[listId],
		showing.map((i) => i.id)
	);
	return reviveIds.length + created.length;
}

/** Lists the user can't see are left alone. */
export async function reorderLists(db: DrizzleClient, userId: string, orderedIds: string[]) {
	const sharedWithUser = db
		.select({ id: resourceSharesTable.resourceId })
		.from(resourceSharesTable)
		.where(
			and(eq(resourceSharesTable.resourceType, 'list'), eq(resourceSharesTable.userId, userId))
		);
	const visible = or(eq(listsTable.createdById, userId), inArray(listsTable.id, sharedWithUser));
	await Promise.all(
		orderedIds.map((id, i) =>
			db
				.update(listsTable)
				.set({ sortOrder: i })
				.where(and(eq(listsTable.id, id), visible))
		)
	);
}

export async function setListItemCompleted(
	db: DrizzleClient,
	listId: string,
	id: string,
	completed: boolean
) {
	const rows = await db
		.update(listItemsTable)
		.set({ completed, completedAt: completed ? new Date() : null })
		.where(itemInList(id, listId))
		.returning();
	return rows[0];
}

export async function deleteListItem(db: DrizzleClient, listId: string, id: string) {
	await db.delete(listItemsTable).where(itemInList(id, listId));
}

export async function getEventsForMonth(
	db: DrizzleClient,
	calendar_slug: string,
	year: number,
	month: number
) {
	const startOfMonth = new Date(year, month - 1, 1).getTime();
	const endOfMonth = new Date(year, month, 1).getTime();
	const events = await db
		.select()
		.from(eventsTable)
		.where(
			and(
				eq(eventsTable.calendar_slug, calendar_slug),
				gt(eventsTable.datetime, startOfMonth),
				lt(eventsTable.datetime, endOfMonth)
			)
		);
	return events;
}

export type CalendarEventRow = {
	id: number;
	calendar_id: number;
	calendar_slug: string;
	datetime: number;
	text: string;
	created_by_name: string;
	created_by_id: string;
	calendar_name: string;
	calendar_colour: string | null;
	isRecurring: boolean;
	recurrenceGroupId: string | null;
};

/** Fetch all events for a given month across all calendars. */
export async function getEventsForMonthAllCalendars(
	db: DrizzleClient,
	year: number,
	month: number
): Promise<CalendarEventRow[]> {
	const windowStart = new Date(year, month - 1, 1).getTime();
	const windowEnd   = new Date(year, month, 1).getTime();

	// Drizzle's TypeScript inference produces nested {event: {...}, calendar: {...}} for
	// joins even when an explicit select is used — the cast corrects the type to match runtime.
	type JoinRow = {
		id: number; calendar_id: number; calendar_slug: string; datetime: number;
		text: string; created_by_name: string; created_by_id: string;
		calendar_name: string; calendar_colour: string | null; recurrenceGroupId: string | null;
	};
	const rows = (await db
		.select({
			id: eventsTable.id,
			calendar_id: eventsTable.calendar_id,
			calendar_slug: eventsTable.calendar_slug,
			datetime: eventsTable.datetime,
			text: eventsTable.text,
			created_by_name: eventsTable.created_by_name,
			created_by_id: eventsTable.created_by_id,
			calendar_name: calendarsTable.name,
			calendar_colour: calendarsTable.colour,
			recurrenceGroupId: eventsTable.recurrenceGroupId
		})
		.from(eventsTable)
		.innerJoin(calendarsTable, eq(eventsTable.calendar_id, calendarsTable.id))
		.where(
			and(
				gt(eventsTable.datetime, windowStart),
				lt(eventsTable.datetime, windowEnd)
			)
		)) as unknown as JoinRow[];

	return rows.map((r) => ({
		...r,
		isRecurring: r.recurrenceGroupId != null
	}));
}

/**
 * Delete this occurrence and all future occurrences in the same recurrence group.
 */
export async function deleteFutureEvents(
	db: DrizzleClient,
	recurrenceGroupId: string,
	fromDatetime: number
) {
	await db
		.delete(eventsTable)
		.where(
			and(
				eq(eventsTable.recurrenceGroupId, recurrenceGroupId),
				gte(eventsTable.datetime, fromDatetime)
			)
		);
}

/**
 * All todo-type lists the user has access to (owned + shared), with role.
 */
export async function getTodoListsForUser(db: DrizzleClient, userId: string) {
	const owned = await db
		.select()
		.from(listsTable)
		.where(and(eq(listsTable.createdById, userId), eq(listsTable.type, 'todo')))
		.orderBy(asc(listsTable.createdAt));

	const shares = await db
		.select({ resourceId: resourceSharesTable.resourceId, permission: resourceSharesTable.permission })
		.from(resourceSharesTable)
		.where(
			and(eq(resourceSharesTable.resourceType, 'list'), eq(resourceSharesTable.userId, userId))
		);

	const sharedIds = shares.map((s) => s.resourceId);
	const sharedTodoLists =
		sharedIds.length > 0
			? await db
					.select()
					.from(listsTable)
					.where(and(inArray(listsTable.id, sharedIds), eq(listsTable.type, 'todo')))
			: [];

	const sharePermMap = new Map(shares.map((s) => [s.resourceId, s.permission as Permission]));

	return [
		...owned.map((l) => ({ ...l, role: 'owner' as const })),
		...sharedTodoLists.map((l) => ({ ...l, role: sharePermMap.get(l.id)! }))
	];
}

/**
 * All task items from accessible todo-type lists.
 * mode='mine': items assigned to userId, or unassigned items created by userId.
 * mode='all':  every item in every accessible todo list.
 */
export async function getTaskItemsForUser(
	db: DrizzleClient,
	userId: string,
	mode: 'mine' | 'all'
) {
	const todoLists = await getTodoListsForUser(db, userId);
	if (todoLists.length === 0) return [];
	const listIds = todoLists.map((l) => l.id);

	const listById = new Map(todoLists.map((l) => [l.id, l]));

	const rows = await db
		.select()
		.from(listItemsTable)
		.where(
			and(
				inArray(listItemsTable.listId, listIds),
				mode === 'mine'
					? or(
							eq(listItemsTable.assignedToId, userId),
							and(isNull(listItemsTable.assignedToId), eq(listItemsTable.createdById, userId))
						)
					: undefined
			)
		)
		.orderBy(asc(listItemsTable.sortOrder), asc(listItemsTable.createdAt));

	return rows.map((item) => {
		const list = listById.get(item.listId);
		return {
			...item,
			listName: list?.name ?? '',
			canEdit: list !== undefined && list.role !== 'viewer'
		};
	});
}

// ---------------------------------------------------------------------------
// Budget
// ---------------------------------------------------------------------------

/** Returns the single household budget, creating it on first call. */
export async function getOrCreateHouseholdBudget(db: DrizzleClient, userId: string) {
	const existing = await db.select().from(budgetsTable).limit(1);
	if (existing[0]) return existing[0];
	const rows = await db
		.insert(budgetsTable)
		.values({ id: crypto.randomUUID(), name: 'Family Budget', createdById: userId, createdAt: new Date() })
		.returning();
	return rows[0];
}

export async function getBudgetItemsForBudget(db: DrizzleClient, budgetId: string) {
	return db
		.select()
		.from(budgetItemsTable)
		.where(eq(budgetItemsTable.budgetId, budgetId))
		.orderBy(asc(budgetItemsTable.sortOrder), asc(budgetItemsTable.createdAt));
}

export async function createBudgetItem(
	db: DrizzleClient,
	input: {
		budgetId: string;
		name: string;
		type: BudgetItemType;
		amount: number;
		frequency: BudgetFrequency;
		sortOrder: number;
	}
) {
	const rows = await db
		.insert(budgetItemsTable)
		.values({ id: crypto.randomUUID(), ...input, createdAt: new Date() })
		.returning();
	return rows[0];
}

export async function updateBudgetItem(
	db: DrizzleClient,
	id: string,
	updates: { name: string; amount: number; frequency: BudgetFrequency }
) {
	await db.update(budgetItemsTable).set(updates).where(eq(budgetItemsTable.id, id));
}

export async function deleteBudgetItem(db: DrizzleClient, id: string) {
	await db.delete(budgetItemsTable).where(eq(budgetItemsTable.id, id));
}

export async function getExpensesForBudget(db: DrizzleClient, budgetId: string) {
	return db
		.select()
		.from(expensesTable)
		.where(eq(expensesTable.budgetId, budgetId))
		.orderBy(desc(expensesTable.date), desc(expensesTable.createdAt));
}

export async function createExpense(
	db: DrizzleClient,
	input: {
		budgetId: string;
		amount: number;
		description: string;
		date: string;
		categoryId: string | null;
		createdById: string;
	}
) {
	const rows = await db
		.insert(expensesTable)
		.values({ id: crypto.randomUUID(), ...input, createdAt: new Date() })
		.returning();
	return rows[0];
}

export async function deleteExpense(db: DrizzleClient, id: string) {
	await db.delete(expensesTable).where(eq(expensesTable.id, id));
}

// ---------------------------------------------------------------------------
// jj-cal-gr8i: meal planning
// ---------------------------------------------------------------------------

const plansOfList = (db: DrizzleClient, listId: string) =>
	db.select({ id: mealPlansTable.id }).from(mealPlansTable).where(eq(mealPlansTable.listId, listId));

/** Saved meals with the date each was last planned for, up to and including `today`. */
export async function getMealsForList(db: DrizzleClient, listId: string, today: string) {
	const date = sql<string>`date(${mealPlansTable.startDate}, ${mealPlanDinnersTable.day} || ' days')`;
	const [meals, history] = await Promise.all([
		db.select().from(mealsTable).where(eq(mealsTable.listId, listId)).orderBy(asc(mealsTable.name)),
		db
			.select({ mealId: mealPlanDinnersTable.mealId, date: sql<string>`max(${date})` })
			.from(mealPlanDinnersTable)
			.innerJoin(mealPlansTable, eq(mealPlansTable.id, mealPlanDinnersTable.planId))
			.where(and(eq(mealPlansTable.listId, listId), lte(date, today)))
			.groupBy(mealPlanDinnersTable.mealId)
	]);
	const lastHad = new Map(history.map((h) => [h.mealId, h.date]));
	return meals.map(({ id, name, ingredients }) => ({
		id,
		name,
		ingredients,
		lastHad: lastHad.get(id) ?? null
	}));
}

/** Every plan for the list with its dinners, oldest first. */
export async function getMealPlans(db: DrizzleClient, listId: string) {
	const [plans, dinners] = await Promise.all([
		db
			.select({
				id: mealPlansTable.id,
				startDate: mealPlansTable.startDate,
				days: mealPlansTable.days
			})
			.from(mealPlansTable)
			.where(eq(mealPlansTable.listId, listId))
			.orderBy(asc(mealPlansTable.startDate), asc(mealPlansTable.createdAt)),
		db
			.select({
				id: mealPlanDinnersTable.id,
				planId: mealPlanDinnersTable.planId,
				day: mealPlanDinnersTable.day,
				mealId: mealPlanDinnersTable.mealId,
				title: mealPlanDinnersTable.title
			})
			.from(mealPlanDinnersTable)
			.where(inArray(mealPlanDinnersTable.planId, plansOfList(db, listId)))
			.orderBy(asc(mealPlanDinnersTable.day), asc(mealPlanDinnersTable.createdAt))
	]);
	return plans.map((plan) => ({
		...plan,
		dinners: dinners.filter((d) => d.planId === plan.id)
	}));
}

/** Create a plan, or change its start day or length. */
export async function saveMealPlan(
	db: DrizzleClient,
	plan: { id: string; listId: string; startDate: string; days: number; createdById: string }
) {
	await db
		.insert(mealPlansTable)
		.values({ ...plan, createdAt: new Date() })
		.onConflictDoUpdate({
			target: mealPlansTable.id,
			set: { startDate: plan.startDate, days: plan.days },
			setWhere: eq(mealPlansTable.listId, plan.listId)
		});
}

export async function deleteMealPlan(db: DrizzleClient, listId: string, id: string) {
	const removed = await db
		.delete(mealPlansTable)
		.where(and(eq(mealPlansTable.id, id), eq(mealPlansTable.listId, listId)))
		.returning({ id: mealPlansTable.id });
	if (removed.length === 0) return;
	await db.delete(mealPlanDinnersTable).where(eq(mealPlanDinnersTable.planId, id));
}

export async function createMealPlanDinner(
	db: DrizzleClient,
	input: {
		id: string;
		listId: string;
		planId: string;
		day: number;
		mealId: string | null;
		title: string;
		createdById: string;
	}
) {
	const { listId, ...dinner } = input;
	const [plans, meals] = await Promise.all([
		db
			.select({ id: mealPlansTable.id })
			.from(mealPlansTable)
			.where(and(eq(mealPlansTable.id, dinner.planId), eq(mealPlansTable.listId, listId))),
		// Only link meals from this list. If it was deleted meanwhile, keep the title.
		db
			.select({ id: mealsTable.id })
			.from(mealsTable)
			.where(and(eq(mealsTable.id, dinner.mealId ?? ''), eq(mealsTable.listId, listId)))
	]);
	if (plans.length === 0) return; // deleted meanwhile, or not this list's
	await db
		.insert(mealPlanDinnersTable)
		.values({ ...dinner, mealId: meals[0]?.id ?? null, createdAt: new Date() })
		.onConflictDoNothing();
}

export async function deleteMealPlanDinner(db: DrizzleClient, listId: string, id: string) {
	await db
		.delete(mealPlanDinnersTable)
		.where(
			and(
				eq(mealPlanDinnersTable.id, id),
				inArray(mealPlanDinnersTable.planId, plansOfList(db, listId))
			)
		);
}

/** Create or update a meal, optionally linking the dinner it was created from. */
export async function saveMeal(
	db: DrizzleClient,
	input: {
		id: string;
		listId: string;
		name: string;
		ingredients: string[];
		createdById: string;
		dinnerId: string | null;
	}
) {
	const { dinnerId, ...meal } = input;
	const saved = await db
		.insert(mealsTable)
		.values({ ...meal, createdAt: new Date() })
		.onConflictDoUpdate({
			target: mealsTable.id,
			set: { name: meal.name, ingredients: meal.ingredients },
			setWhere: eq(mealsTable.listId, meal.listId)
		})
		.returning({ id: mealsTable.id });
	if (saved.length === 0) return;

	await db
		.update(mealPlanDinnersTable)
		.set({ mealId: meal.id, title: meal.name })
		.where(
			and(
				inArray(mealPlanDinnersTable.planId, plansOfList(db, meal.listId)),
				or(
					eq(mealPlanDinnersTable.mealId, meal.id),
					dinnerId ? eq(mealPlanDinnersTable.id, dinnerId) : undefined
				)
			)
		);
}

/** Dinners in past and future plans keep their title; only the link is dropped. */
export async function deleteMeal(db: DrizzleClient, listId: string, id: string) {
	await db
		.update(mealPlanDinnersTable)
		.set({ mealId: null })
		.where(and(eq(mealPlanDinnersTable.mealId, id), inArray(mealPlanDinnersTable.planId, plansOfList(db, listId))));
	await db.delete(mealsTable).where(and(eq(mealsTable.id, id), eq(mealsTable.listId, listId)));
}
