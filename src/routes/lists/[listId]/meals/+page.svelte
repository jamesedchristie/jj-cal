<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '$lib/components/Button.svelte';
	import { addDays, formatDate, sydneyToday, timeAgo, weekStart } from '$lib/week';
	import { getList } from '../data.remote';
	import GroceriesSheet from './GroceriesSheet.svelte';
	import MealSheet from './MealSheet.svelte';
	import { createMealsStore, type Meal, type PlanEntry } from './meals-store.svelte';
	import PlanSheet from './PlanSheet.svelte';

	const list = $derived(await getList());
	const canEdit = $derived(list.role === 'owner' || list.role === 'editor');

	const today = sydneyToday();
	const thisWeek = weekStart(today);

	let view = $state<'week' | 'meals'>('week');
	let from = $state(thisWeek);
	const days = $derived(Array.from({ length: 7 }, (_, i) => addDays(from, i)));

	const store = createMealsStore(page.params.listId!, () => from);

	// Dinners already eaten don't need shopping for
	const ingredients = $derived(store.ingredientsSince(today));

	type Sheet =
		| { type: 'plan'; date: string }
		| { type: 'meal'; meal: Meal | null; entry: PlanEntry | null }
		| { type: 'groceries' };
	let sheet = $state.raw<Sheet | null>(null);
	const close = () => (sheet = null);

	// Close the sheet, then act on what it was open for. The second of a double tap
	// finds it already closed and does nothing.
	function finish<T extends Sheet['type']>(
		type: T,
		action: (sheet: Extract<Sheet, { type: T }>) => unknown
	) {
		const open = sheet;
		sheet = null;
		if (open?.type === type) void action(open as Extract<Sheet, { type: T }>);
	}

	const weekLabel = $derived.by(() => {
		if (from === thisWeek) return 'This week';
		if (from === addDays(thisWeek, 7)) return 'Next week';
		if (from === addDays(thisWeek, -7)) return 'Last week';
		return null;
	});
	const weekRange = $derived.by(() => {
		const end = addDays(from, 6);
		const year = end.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric';
		return `${formatDate(from, { day: 'numeric', month: 'short' })} – ${formatDate(end, { day: 'numeric', month: 'short', year })}`;
	});

	function entryNote(entry: PlanEntry): string | null {
		const count = store.mealFor(entry)?.ingredients.length ?? 0;
		if (count > 0) return `${count} ${count === 1 ? 'ingredient' : 'ingredients'}`;
		return canEdit && entry.date >= today ? 'Add ingredients' : null;
	}
</script>

{#snippet chevron(points: string)}
	<svg
		xmlns="http://www.w3.org/2000/svg"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<polyline {points} />
	</svg>
{/snippet}

<div class="page">
	<div class="page-header">
		<a href={resolve(`/lists/${list.id}`)} class="icon-btn" aria-label="Back to {list.name}">
			{@render chevron('15 18 9 12 15 6')}
		</a>
		<h1>Dinners</h1>
		<div class="view-toggle">
			<button type="button" class:active={view === 'week'} onclick={() => (view = 'week')}
				>Week</button
			>
			<button type="button" class:active={view === 'meals'} onclick={() => (view = 'meals')}
				>Saved meals</button
			>
		</div>
	</div>

	{#if view === 'week'}
		<div class="week-nav">
			<button
				type="button"
				class="icon-btn"
				aria-label="Previous week"
				onclick={() => (from = addDays(from, -7))}>{@render chevron('15 18 9 12 15 6')}</button
			>
			<button
				type="button"
				class="week-label"
				title="Go to this week"
				onclick={() => (from = thisWeek)}
			>
				{#if weekLabel}<strong>{weekLabel}</strong>{/if}
				<span class:strong={!weekLabel}>{weekRange}</span>
			</button>
			<button
				type="button"
				class="icon-btn"
				aria-label="Next week"
				onclick={() => (from = addDays(from, 7))}>{@render chevron('9 18 15 12 9 6')}</button
			>
		</div>

		<ul class="scroll-area">
			{#each days as date (date)}
				{@const entries = store.plan.filter((e) => e.date === date)}
				<li class="day" class:today={date === today}>
					<div class="day-label">
						<span class="weekday">{formatDate(date, { weekday: 'short' })}</span>
						<span class="day-number">{formatDate(date, { day: 'numeric' })}</span>
					</div>
					<div class="entries">
						{#each entries as entry (entry.id)}
							{@const note = entryNote(entry)}
							<svelte:element
								this={canEdit ? 'button' : 'div'}
								type={canEdit ? 'button' : undefined}
								role={canEdit ? 'button' : undefined}
								class="entry"
								onclick={canEdit
									? () => (sheet = { type: 'meal', meal: store.mealFor(entry), entry })
									: undefined}
							>
								<span class="title">{entry.title}</span>
								{#if note}<span class="note">{note}</span>{/if}
							</svelte:element>
						{:else}
							{#if !canEdit}<span class="note">Nothing planned</span>{/if}
						{/each}
					</div>
					{#if canEdit}
						<button
							type="button"
							class="icon-btn add"
							aria-label="Add dinner on {formatDate(date, { weekday: 'long' })}"
							onclick={() => (sheet = { type: 'plan', date })}
						>
							<svg
								xmlns="http://www.w3.org/2000/svg"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								aria-hidden="true"
							>
								<line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
							</svg>
						</button>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<ul class="scroll-area">
			{#each store.meals as meal (meal.id)}
				<li>
					<svelte:element
						this={canEdit ? 'button' : 'div'}
						type={canEdit ? 'button' : undefined}
						role={canEdit ? 'button' : undefined}
						class="meal"
						onclick={canEdit ? () => (sheet = { type: 'meal', meal, entry: null }) : undefined}
					>
						<span class="meal-top">
							<span class="title">{meal.name}</span>
							{#if meal.lastHad}<span class="note">{timeAgo(meal.lastHad, today)}</span>{/if}
						</span>
						{#if meal.ingredients.length > 0}
							<span class="note">{meal.ingredients.join(', ')}</span>
						{/if}
					</svelte:element>
				</li>
			{:else}
				<li class="empty">No saved meals yet.</li>
			{/each}
		</ul>
	{/if}

	{#if canEdit && view === 'meals'}
		<div class="bottom-action">
			<Button
				style="width: 100%; min-height: var(--space-12)"
				onclick={() => (sheet = { type: 'meal', meal: null, entry: null })}>New meal</Button
			>
		</div>
	{:else if canEdit && ingredients.length > 0}
		<div class="bottom-action">
			<Button
				style="width: 100%; min-height: var(--space-12)"
				onclick={() => (sheet = { type: 'groceries' })}>Add ingredients to {list.name}</Button
			>
		</div>
	{/if}
</div>

{#if sheet?.type === 'plan'}
	<PlanSheet
		date={sheet.date}
		{today}
		meals={store.meals}
		onPick={(title, mealId) => finish('plan', ({ date }) => store.addToPlan(date, title, mealId))}
		onClose={close}
	/>
{:else if sheet?.type === 'meal'}
	<MealSheet
		meal={sheet.meal}
		entry={sheet.entry}
		knownNames={store.knownNames}
		onSave={(name, ingredients) =>
			finish('meal', ({ meal, entry }) =>
				store.saveMeal({
					id: meal?.id ?? null,
					name,
					ingredients,
					entryId: entry?.id ?? null
				})
			)}
		onRemoveFromPlan={() => finish('meal', ({ entry }) => entry && store.removeFromPlan(entry))}
		onDelete={() => finish('meal', ({ meal }) => meal && store.removeMeal(meal.id))}
		onClose={close}
	/>
{:else if sheet?.type === 'groceries'}
	<GroceriesSheet
		listName={list.name}
		{ingredients}
		onAdd={(names) => finish('groceries', () => store.addToGroceries(names))}
		onClose={close}
	/>
{/if}

<style>
	.page {
		display: flex;
		flex-direction: column;
		height: 100%;
		overflow: hidden;
	}

	.page-header,
	.week-nav {
		flex: none;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-4);
	}

	h1 {
		flex: 1;
		font-size: var(--font-size-lg);
		font-weight: var(--font-weight-bold);
	}

	.icon-btn {
		flex: none;
		display: flex;
		padding: var(--space-2);
		color: var(--color-text-muted);
		background: none;
		border: none;
		cursor: pointer;

		svg {
			width: var(--space-6);
			height: var(--space-6);
		}
	}

	.view-toggle {
		display: flex;
		border: 1px solid var(--color-border);
		border-radius: var(--radius-full);
		overflow: hidden;

		button {
			padding: var(--space-2) var(--space-3);
			font-size: var(--font-size-xs);
			color: var(--color-text-muted);
			background: none;
			border: none;
			cursor: pointer;

			&.active {
				color: var(--color-primary-text);
				background: var(--color-primary);
			}
		}
	}

	.week-label {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: var(--space-10);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
		background: none;
		border: none;
		cursor: pointer;

		strong,
		.strong {
			font-size: var(--font-size-base);
			font-weight: var(--font-weight-semibold);
			color: var(--color-text);
		}
	}

	.scroll-area {
		flex: 1;
		overflow-y: auto;
		padding: 0 var(--space-4) var(--space-4);
	}

	.day {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--space-16);
		border-bottom: 1px solid var(--color-border);
	}

	.day-label {
		flex: none;
		display: flex;
		flex-direction: column;
		align-items: center;
		width: var(--space-10);
		padding: var(--space-1) 0;
		border-radius: var(--radius-md);

		.today & {
			color: var(--color-primary-text);
			background: var(--color-primary);
		}
	}

	.weekday {
		font-size: var(--font-size-xs);
	}

	.day-number {
		font-size: var(--font-size-md);
		font-weight: var(--font-weight-semibold);
	}

	.entries {
		flex: 1;
		min-width: 0;
	}

	.entry,
	.meal {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: var(--space-1);
		width: 100%;
		min-height: var(--space-12);
		padding: var(--space-2) 0;
		text-align: left;
		color: var(--color-text);
		background: none;
		border: none;
	}

	button.entry,
	button.meal {
		cursor: pointer;
	}

	.meal {
		min-height: var(--space-16);
		border-bottom: 1px solid var(--color-border);
	}

	.meal-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);

		.note {
			flex: none;
		}
	}

	.title {
		font-size: var(--font-size-base);
	}

	.note,
	.empty {
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}

	.empty {
		padding: var(--space-4) 0;
	}

	.bottom-action {
		flex: none;
		padding: var(--space-3) var(--space-4);
	}
</style>
