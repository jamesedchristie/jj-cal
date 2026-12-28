import { command, getRequestEvent, query } from '$app/server';
import {
	addNamesToList,
	createMealPlanDinner,
	deleteMeal,
	deleteMealPlan,
	deleteMealPlanDinner,
	getMealPlans,
	getMealsForList,
	saveMeal,
	saveMealPlan
} from '$lib/server/db/queries';
import { requireListAccess, requireListEditor } from '$lib/server/list-access';
import { sydneyToday } from '$lib/week';
import * as v from 'valibot';
import { getItems } from '../data.remote';
import { MAX_DAYS } from './limits';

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

export const getPlans = query(v.object({ listId: id }), async ({ listId }) => {
	const { db } = await authorise(listId, 'view');
	return getMealPlans(db, listId);
});

function refresh(listId: string) {
	void getPlans({ listId }).refresh();
	void getMeals({ listId }).refresh(); // "last had" depends on the plans
}

/** Creates the plan if it doesn't exist yet. */
export const updatePlan = command(
	v.object({
		id,
		listId: id,
		startDate: date,
		days: v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(MAX_DAYS))
	}),
	async (plan) => {
		const { db, userId } = await authorise(plan.listId, 'edit');
		await saveMealPlan(db, { ...plan, createdById: userId });
		refresh(plan.listId);
	}
);

export const removePlan = command(v.object({ id, listId: id }), async ({ id, listId }) => {
	const { db } = await authorise(listId, 'edit');
	await deleteMealPlan(db, listId, id);
	refresh(listId);
});

export const addDinner = command(
	v.object({
		id,
		listId: id,
		planId: id,
		day: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(MAX_DAYS - 1)),
		mealId: v.nullable(id),
		title: name
	}),
	async (dinner) => {
		const { db, userId } = await authorise(dinner.listId, 'edit');
		await createMealPlanDinner(db, { ...dinner, createdById: userId });
		refresh(dinner.listId);
	}
);

export const removeDinner = command(v.object({ id, listId: id }), async ({ id, listId }) => {
	const { db } = await authorise(listId, 'edit');
	await deleteMealPlanDinner(db, listId, id);
	refresh(listId);
});

export const updateMeal = command(
	v.object({ id, listId: id, name, ingredients: names, dinnerId: v.nullable(id) }),
	async (meal) => {
		const { db, userId } = await authorise(meal.listId, 'edit');
		await saveMeal(db, { ...meal, createdById: userId });
		refresh(meal.listId);
	}
);

export const removeMeal = command(v.object({ id, listId: id }), async ({ id, listId }) => {
	const { db } = await authorise(listId, 'edit');
	await deleteMeal(db, listId, id);
	refresh(listId);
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
