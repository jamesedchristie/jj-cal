import type { RemoteQueryOverride } from '@sveltejs/kit';
import { getToastService, ToastMessage } from '$lib/components/toast/toastService.svelte';
import { itemKey } from '$lib/item-order';
import { offlineQueue } from '$lib/offline-queue.svelte';
import { isEffectivelyComplete } from '$lib/recurrence';
import { getItems } from '../data.remote';
import {
	addToGroceries,
	addToPlan,
	getMeals,
	getPlan,
	removeFromPlan,
	removeMeal,
	updateMeal
} from './data.remote';

export type Meal = Awaited<ReturnType<typeof getMeals>>[number];
export type PlanEntry = Awaited<ReturnType<typeof getPlan>>[number];

export type Ingredient = {
	key: string;
	text: string;
	/** Names of the planned meals that need it. */
	meals: string[];
	onList: boolean;
	/** Set if it was ticked off recently, so there's probably still some at home. */
	boughtAt: Date | null;
};

/** Shorter than a week, so last week's shop doesn't count. */
const RECENTLY_BOUGHT_MS = 5 * 24 * 60 * 60 * 1000;

// Register each command so writes queued while offline can be replayed by key.
offlineQueue.registerCommand('meals:addToPlan', (args) => addToPlan(args as never));
offlineQueue.registerCommand('meals:removeFromPlan', (args) => removeFromPlan(args as never));
offlineQueue.registerCommand('meals:updateMeal', (args) => updateMeal(args as never));
offlineQueue.registerCommand('meals:removeMeal', (args) => removeMeal(args as never));
offlineQueue.registerCommand('meals:addToGroceries', (args) => addToGroceries(args as never));

export function createMealsStore(listId: string, getFrom: () => string) {
	const toast = getToastService();
	const offlineReleases = new Set<() => void>();

	const planQuery = () => getPlan({ listId, from: getFrom() });
	const mealsQuery = () => getMeals({ listId });

	$effect(() =>
		offlineQueue.onDrained(async () => {
			const releases = [...offlineReleases];
			offlineReleases.clear();
			// Fresh data first, then drop the overrides (see list-store)
			await Promise.allSettled([
				planQuery().refresh(),
				mealsQuery().refresh(),
				getItems().refresh()
			]);
			for (const release of releases) release();
		})
	);

	const plan = $derived<PlanEntry[]>(planQuery().current ?? []);
	const meals = $derived<Meal[]>(mealsQuery().current ?? []);
	const items = $derived(getItems().current ?? []);
	// SvelteKit discards a query once nothing on screen reads it. Meals and items are
	// often only read by an open sheet, so without this, closing the sheet would
	// leave them stuck on old data.
	$effect(() => void [plan, meals, items]);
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
		get plan() {
			return plan;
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

		mealFor(entry: PlanEntry): Meal | null {
			return entry.mealId ? (mealById.get(entry.mealId) ?? null) : null;
		},

		/** Everything needed for this week's dinners from `since` onwards, once each. */
		ingredientsSince(since: string): Ingredient[] {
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
			for (const entry of plan) {
				const meal = entry.mealId ? mealById.get(entry.mealId) : undefined;
				if (!meal || entry.date < since) continue;
				for (const text of meal.ingredients) {
					const key = itemKey(text);
					const existing = out.get(key);
					if (existing) {
						if (!existing.meals.includes(meal.name)) existing.meals.push(meal.name);
						continue;
					}
					out.set(key, {
						key,
						text,
						meals: [meal.name],
						onList: showing.has(key),
						boughtAt: bought.get(key) ?? null
					});
				}
			}
			return [...out.values()];
		},

		addToPlan(date: string, title: string, mealId: string | null) {
			const entry = { id: crypto.randomUUID(), date, title, mealId };
			const args = { ...entry, listId };
			const override = planQuery().withOverride((plan) => [
				...plan.filter((e) => e.id !== entry.id),
				entry
			]);
			return dispatch(
				'meals:addToPlan',
				args,
				() => addToPlan(args).updates(override),
				[override],
				'Failed to add dinner'
			);
		},

		removeFromPlan({ id, date }: PlanEntry) {
			const args = { id, date, listId };
			const override = planQuery().withOverride((plan) => plan.filter((e) => e.id !== id));
			return dispatch(
				'meals:removeFromPlan',
				args,
				() => removeFromPlan(args).updates(override),
				[override],
				'Failed to remove dinner'
			);
		},

		/** Creates the meal if `id` is null, linking it to the plan entry it came from. */
		saveMeal(input: {
			id: string | null;
			name: string;
			ingredients: string[];
			entryId: string | null;
		}) {
			const { name, ingredients, entryId } = input;
			const id = input.id ?? crypto.randomUUID();
			const args = { id, name, ingredients, entryId, listId };
			const overrides = [
				mealsQuery().withOverride((meals) => {
					const lastHad = meals.find((m) => m.id === id)?.lastHad ?? null;
					return [...meals.filter((m) => m.id !== id), { id, name, ingredients, lastHad }].sort(
						(a, b) => a.name.localeCompare(b.name)
					);
				}),
				planQuery().withOverride((plan) =>
					plan.map((e) =>
						e.mealId === id || e.id === entryId ? { ...e, mealId: id, title: name } : e
					)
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
				mealsQuery().withOverride((meals) => meals.filter((m) => m.id !== id)),
				planQuery().withOverride((plan) =>
					plan.map((e) => (e.mealId === id ? { ...e, mealId: null } : e))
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
