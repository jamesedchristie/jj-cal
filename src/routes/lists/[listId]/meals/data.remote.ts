import { command, getRequestEvent, query, requested } from '$app/server';
import {
	addNamesToList,
	createMealPlanEntry,
	deleteMeal,
	deleteMealPlanEntry,
	getMealPlan,
	getMealsForList,
	saveMeal
} from '$lib/server/db/queries';
import { requireListAccess, requireListEditor } from '$lib/server/list-access';
import { addDays, sydneyToday, weekStart } from '$lib/week';
import * as v from 'valibot';
import { getItems } from '../data.remote';

const id = v.pipe(v.string(), v.nonEmpty(), v.maxLength(100));
const date = v.pipe(v.string(), v.isoDate());
const name = v.pipe(v.string(), v.trim(), v.nonEmpty(), v.maxLength(200));
const names = v.pipe(v.array(name), v.maxLength(200));

// The list ID is passed explicitly rather than read from the route: writes queued
// offline can be replayed from any page.
async function authorise(listId: string, level: 'view' | 'edit') {
	const { locals } = getRequestEvent();
	if (!locals.user) throw 'Not authenticated';
	const check = level === 'edit' ? requireListEditor : requireListAccess;
	await check(locals.db, listId, locals.user.id);
	return { db: locals.db, userId: locals.user.id };
}

export const getMeals = query(v.object({ listId: id }), async ({ listId }) => {
	const { db } = await authorise(listId, 'view');
	return getMealsForList(db, listId, sydneyToday());
});

/** One week of the plan. `from` is always a Monday. */
export const getPlan = query(v.object({ listId: id, from: date }), async ({ listId, from }) => {
	const { db } = await authorise(listId, 'view');
	return getMealPlan(db, listId, from, addDays(from, 7));
});

function refreshPlan(listId: string, date: string) {
	void getPlan({ listId, from: weekStart(date) }).refresh();
	void getMeals({ listId }).refresh(); // for "last had"
}

export const addToPlan = command(
	v.object({ id, listId: id, date, mealId: v.nullable(id), title: name }),
	async (entry) => {
		const { db, userId } = await authorise(entry.listId, 'edit');
		await createMealPlanEntry(db, { ...entry, createdById: userId });
		refreshPlan(entry.listId, entry.date);
	}
);

export const removeFromPlan = command(
	v.object({ id, listId: id, date }),
	async ({ id, listId, date }) => {
		const { db } = await authorise(listId, 'edit');
		await deleteMealPlanEntry(db, listId, id);
		refreshPlan(listId, date);
	}
);

export const updateMeal = command(
	v.object({ id, listId: id, name, ingredients: names, entryId: v.nullable(id) }),
	async (meal) => {
		const { db, userId } = await authorise(meal.listId, 'edit');
		await saveMeal(db, { ...meal, createdById: userId });
		void getMeals({ listId: meal.listId }).refresh();
		await requested(getPlan, 1).refreshAll();
	}
);

export const removeMeal = command(v.object({ id, listId: id }), async ({ id, listId }) => {
	const { db } = await authorise(listId, 'edit');
	await deleteMeal(db, listId, id);
	void getMeals({ listId }).refresh();
	await requested(getPlan, 1).refreshAll();
});

export const addToGroceries = command(
	v.object({ listId: id, names }),
	async ({ listId, names }) => {
		const { db, userId } = await authorise(listId, 'edit');
		const added = await addNamesToList(db, { listId, names, userId });
		// getItems reads the list from the route, which a replay may not be on
		if (getRequestEvent().params.listId === listId) void getItems().refresh();
		return { added };
	}
);
