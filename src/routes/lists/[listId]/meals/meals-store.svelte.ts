import type { RemoteQueryOverride } from '$app/server';
import { getToastService, ToastMessage } from '#lib/components/toast/toastService.svelte.ts';
import { itemKey } from '#lib/item-order.ts';
import { offlineQueue } from '#lib/offline-queue.svelte.ts';
import { isEffectivelyComplete } from '#lib/recurrence.ts';
import { addDays } from '#lib/week.ts';
import { getItems } from '../data.remote';
import {
	addDinner,
	addToGroceries,
	getMeals,
	getPlans,
	removeDinner,
	removeMeal,
	removePlan,
	updateMeal,
	updatePlan
} from './data.remote';

export type Meal = Awaited<ReturnType<typeof getMeals>>[number];
export type Plan = Awaited<ReturnType<typeof getPlans>>[number];
export type Dinner = Plan['dinners'][number];

export type Ingredient = {
	key: string;
	text: string;
	/** Names of the planned meals that need it. */
	meals: string[];
	/** Only needed for dinners from days gone by. */
	past: boolean;
	onList: boolean;
	/** Set if it was ticked off recently, so there's probably still some at home. */
	boughtAt: Date | null;
};

/** Shorter than a week, so the last plan's shop doesn't count. */
const RECENTLY_BOUGHT_MS = 5 * 24 * 60 * 60 * 1000;

// Register each command so writes queued while offline can be replayed by key.
offlineQueue.registerCommand('meals:updatePlan', (args) => updatePlan(args as never));
offlineQueue.registerCommand('meals:removePlan', (args) => removePlan(args as never));
offlineQueue.registerCommand('meals:addDinner', (args) => addDinner(args as never));
offlineQueue.registerCommand('meals:removeDinner', (args) => removeDinner(args as never));
offlineQueue.registerCommand('meals:updateMeal', (args) => updateMeal(args as never));
offlineQueue.registerCommand('meals:removeMeal', (args) => removeMeal(args as never));
offlineQueue.registerCommand('meals:addToGroceries', (args) => addToGroceries(args as never));

export function createMealsStore(listId: string) {
	const toast = getToastService();
	const offlineReleases = new Set<() => void>();

	// Held for as long as the store lives (see list-store)
	const plansQuery = getPlans({ listId });
	const mealsQuery = getMeals({ listId });
	const itemsQuery = getItems(listId);

	$effect(() =>
		offlineQueue.onDrained(async () => {
			const releases = [...offlineReleases];
			offlineReleases.clear();
			// Fresh data first, then drop the overrides (see list-store)
			await Promise.allSettled([plansQuery.refresh(), mealsQuery.refresh(), itemsQuery.refresh()]);
			for (const release of releases) release();
		})
	);

	const plans = $derived<Plan[] | undefined>(plansQuery.current);
	const meals = $derived<Meal[]>(mealsQuery.current ?? []);
	const items = $derived(itemsQuery.current ?? []);
	// Meals and items are often only read by an open sheet. Reading them here as well
	// loads them up front and keeps them current while it's closed.
	$effect(() => void [plans, meals, items]);
	const mealById = $derived(new Map(meals.map((m) => [m.id, m])));

	/** Runs the command, or queues it if offline. Resolves to null if it failed. */
	async function dispatch<T>(
		key: string,
		args: unknown,
		run: () => Promise<T>,
		overrides: RemoteQueryOverride[],
		errorMsg: string
	): Promise<T | 'queued' | null> {
		if (!offlineQueue.online) {
			offlineQueue.enqueueCommand(key, args);
			for (const release of overrides) offlineReleases.add(release);
			return 'queued';
		}
		try {
			return await run();
		} catch {
			toast().show(new ToastMessage(errorMsg, { type: 'error' }));
			return null;
		}
	}

	return {
		/** Oldest first. Undefined until loaded. */
		get plans() {
			return plans;
		},
		get meals() {
			return meals;
		},
		/** Names used on the list before, so ingredients can match them exactly. */
		get knownNames(): string[] {
			const names = new Map(items.map((i) => [itemKey(i.text), i.text]));
			for (const m of meals) {
				for (const text of m.ingredients) {
					if (!names.has(itemKey(text))) names.set(itemKey(text), text);
				}
			}
			return [...names.values()];
		},

		mealFor(dinner: Dinner): Meal | null {
			return dinner.mealId ? (mealById.get(dinner.mealId) ?? null) : null;
		},

		/** Everything the plan's dinners need, once each. */
		ingredientsFor(plan: Plan, today: string): Ingredient[] {
			const showing = new Set(
				items.filter((i) => !isEffectivelyComplete(i)).map((i) => itemKey(i.text))
			);
			const bought = new Map<string, Date>();
			for (const i of items) {
				if (!i.completedAt || Date.now() - i.completedAt.getTime() > RECENTLY_BOUGHT_MS) continue;
				const previous = bought.get(itemKey(i.text));
				if (!previous || previous < i.completedAt) bought.set(itemKey(i.text), i.completedAt);
			}

			const out = new Map<string, Ingredient>();
			for (const dinner of plan.dinners) {
				const meal = this.mealFor(dinner);
				if (!meal) continue;
				const past = addDays(plan.startDate, dinner.day) < today;
				for (const text of meal.ingredients) {
					const key = itemKey(text);
					const existing = out.get(key);
					if (existing && existing.past === past) {
						if (!existing.meals.includes(meal.name)) existing.meals.push(meal.name);
						continue;
					}
					// Dinners come in day order, so this one is still ahead: it's the one that counts
					out.set(key, {
						key,
						text,
						meals: [meal.name],
						past,
						onList: showing.has(key),
						boughtAt: bought.get(key) ?? null
					});
				}
			}
			return [...out.values()];
		},

		/** Creates the plan, or updates the one with the same ID. */
		savePlan(input: { id: string; startDate: string; days: number }) {
			const { id, startDate, days } = input;
			const args = { id, startDate, days, listId };
			const override = plansQuery.withOverride((plans) => {
				const dinners = plans.find((p) => p.id === id)?.dinners ?? [];
				return [...plans.filter((p) => p.id !== id), { id, startDate, days, dinners }].sort(
					(a, b) => a.startDate.localeCompare(b.startDate)
				);
			});
			return dispatch(
				'meals:updatePlan',
				args,
				() => updatePlan(args).updates(override),
				[override],
				'Failed to save plan'
			);
		},

		removePlan(id: string) {
			const args = { id, listId };
			const override = plansQuery.withOverride((plans) => plans.filter((p) => p.id !== id));
			return dispatch(
				'meals:removePlan',
				args,
				() => removePlan(args).updates(override),
				[override],
				'Failed to delete plan'
			);
		},

		addDinner(planId: string, day: number, title: string, mealId: string | null) {
			const dinner = { id: crypto.randomUUID(), planId, day, title, mealId };
			const args = { ...dinner, listId };
			const override = plansQuery.withOverride((plans) =>
				plans.map((p) =>
					p.id === planId
						? {
								...p,
								dinners: [...p.dinners.filter((d) => d.id !== dinner.id), dinner].sort(
									(a, b) => a.day - b.day
								)
							}
						: p
				)
			);
			return dispatch(
				'meals:addDinner',
				args,
				() => addDinner(args).updates(override),
				[override],
				'Failed to add dinner'
			);
		},

		removeDinner(id: string) {
			const args = { id, listId };
			const override = plansQuery.withOverride((plans) =>
				plans.map((p) => ({ ...p, dinners: p.dinners.filter((d) => d.id !== id) }))
			);
			return dispatch(
				'meals:removeDinner',
				args,
				() => removeDinner(args).updates(override),
				[override],
				'Failed to remove dinner'
			);
		},

		/** Creates the meal if `id` is null, linking it to the dinner it came from. */
		saveMeal(input: {
			id: string | null;
			name: string;
			ingredients: string[];
			dinnerId: string | null;
		}) {
			const { name, ingredients, dinnerId } = input;
			const id = input.id ?? crypto.randomUUID();
			const args = { id, name, ingredients, dinnerId, listId };
			const overrides = [
				mealsQuery.withOverride((meals) => {
					const lastHad = meals.find((m) => m.id === id)?.lastHad ?? null;
					return [...meals.filter((m) => m.id !== id), { id, name, ingredients, lastHad }].sort(
						(a, b) => a.name.localeCompare(b.name)
					);
				}),
				plansQuery.withOverride((plans) =>
					plans.map((p) => ({
						...p,
						dinners: p.dinners.map((d) =>
							d.mealId === id || d.id === dinnerId ? { ...d, mealId: id, title: name } : d
						)
					}))
				)
			];
			return dispatch(
				'meals:updateMeal',
				args,
				() => updateMeal(args).updates(...overrides),
				overrides,
				'Failed to save meal'
			);
		},

		removeMeal(id: string) {
			const args = { id, listId };
			const overrides = [
				mealsQuery.withOverride((meals) => meals.filter((m) => m.id !== id)),
				plansQuery.withOverride((plans) =>
					plans.map((p) => ({
						...p,
						dinners: p.dinners.map((d) => (d.mealId === id ? { ...d, mealId: null } : d))
					}))
				)
			];
			return dispatch(
				'meals:removeMeal',
				args,
				() => removeMeal(args).updates(...overrides),
				overrides,
				'Failed to delete meal'
			);
		},

		async addToGroceries(names: string[]) {
			const args = { listId, names };
			const result = await dispatch(
				'meals:addToGroceries',
				args,
				() => addToGroceries(args),
				[],
				'Failed to add to list'
			);
			if (result === null) return;
			const message =
				result === 'queued'
					? 'Will be added when you’re back online'
					: `Added ${result.added} ${result.added === 1 ? 'item' : 'items'}`;
			toast().show(new ToastMessage(message, { type: 'success' }));
		}
	};
}
