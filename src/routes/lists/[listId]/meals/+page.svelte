<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Button from '#lib/components/Button.svelte';
	import { addDays, formatDate, sydneyToday, timeAgo } from '#lib/week.ts';
	import { getList } from '../data.remote';
	import DinnerSheet from './DinnerSheet.svelte';
	import GroceriesSheet from './GroceriesSheet.svelte';
	import { MAX_DAYS } from './limits';
	import MealSheet from './MealSheet.svelte';
	import { createMealsStore, type Dinner, type Meal, type Plan } from './meals-store.svelte';
	import StartSheet from './StartSheet.svelte';

	const list = $derived(await getList(page.params.listId!));
	const canEdit = $derived(list.role === 'owner' || list.role === 'editor');
	const today = sydneyToday();

	let view = $state<'plan' | 'meals'>('plan');
	const store = createMealsStore(page.params.listId!);

	const plans = $derived(store.plans ?? []);
	const lastDay = (plan: Plan) => addDays(plan.startDate, plan.days - 1);

	// Open on the plan we're in the middle of, else the next one, else the latest
	let selectedId = $state<string | null>(null);
	const plan = $derived(
		plans.find((p) => p.id === selectedId) ??
			plans.findLast((p) => p.startDate <= today && lastDay(p) >= today) ??
			plans.find((p) => p.startDate > today) ??
			plans.at(-1)
	);
	const index = $derived(plan ? plans.indexOf(plan) : -1);

	// Never hide a dinner, even if someone else shortened the plan as it was added
	const days = $derived(
		plan
			? Array.from(
					{ length: Math.max(plan.days, ...plan.dinners.map((d) => d.day + 1)) },
					(_, day) => ({
						day,
						date: addDays(plan.startDate, day),
						dinners: plan.dinners.filter((d) => d.day === day)
					})
				)
			: []
	);

	const ingredients = $derived(plan ? store.ingredientsFor(plan, today) : []);

	const suggestedStart = $derived.by(() => {
		if (plans.length === 0) return null;
		const next = addDays(plans.map(lastDay).sort().at(-1)!, 1);
		return next >= today ? next : null;
	});

	type Sheet =
		| { type: 'start'; plan: Plan | null }
		| { type: 'dinner'; planId: string; day: number; date: string }
		| { type: 'meal'; meal: Meal | null; dinner: Dinner | null; date: string | null }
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

	function savePlan(existing: Plan | null, startDate: string) {
		const id = existing?.id ?? crypto.randomUUID();
		selectedId = id;
		void store.savePlan({ id, startDate, days: existing?.days ?? 7 });
	}

	function planLabel(plan: Plan): string {
		const end = lastDay(plan);
		const year = end.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric';
		const options = { weekday: 'short', day: 'numeric', month: 'short' } as const;
		return `${formatDate(plan.startDate, options)} – ${formatDate(end, { ...options, year })}`.replaceAll(
			',',
			''
		);
	}

	function dinnerNote(dinner: Dinner, date: string): string | null {
		const count = store.mealFor(dinner)?.ingredients.length ?? 0;
		if (count > 0) return `${count} ${count === 1 ? 'ingredient' : 'ingredients'}`;
		return canEdit && date >= today ? 'Add ingredients' : null;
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

{#snippet plus()}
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
{/snippet}

<div class="page">
	<div class="page-header">
		<a
			href={resolve('/lists/[listId]', { listId: list.id })}
			class="icon-btn"
			aria-label="Back to {list.name}"
		>
			{@render chevron('15 18 9 12 15 6')}
		</a>
		<h1>Dinners</h1>
		<div class="view-toggle">
			<button type="button" class:active={view === 'plan'} onclick={() => (view = 'plan')}
				>Plan</button
			>
			<button type="button" class:active={view === 'meals'} onclick={() => (view = 'meals')}
				>Saved meals</button
			>
		</div>
	</div>

	{#if view === 'plan' && plan}
		<div class="plan-nav">
			<button
				type="button"
				class="icon-btn"
				aria-label="Previous plan"
				disabled={index === 0}
				onclick={() => (selectedId = plans[index - 1].id)}
				>{@render chevron('15 18 9 12 15 6')}</button
			>
			<div class="plan-label">
				<strong>{planLabel(plan)}</strong>
				{#if canEdit}
					<button type="button" class="link" onclick={() => (sheet = { type: 'start', plan })}
						>Edit plan</button
					>
				{/if}
			</div>
			{#if index < plans.length - 1}
				<button
					type="button"
					class="icon-btn"
					aria-label="Next plan"
					onclick={() => (selectedId = plans[index + 1].id)}
					>{@render chevron('9 18 15 12 9 6')}</button
				>
			{:else if canEdit}
				<button
					type="button"
					class="icon-btn"
					aria-label="New plan"
					onclick={() => (sheet = { type: 'start', plan: null })}>{@render plus()}</button
				>
			{:else}
				<span class="icon-btn" aria-hidden="true"></span>
			{/if}
		</div>

		<div class="scroll-area">
			<ul>
				{#each days as { day, date, dinners } (day)}
					<li class="day" class:today={date === today}>
						<div class="day-label">
							<span class="weekday">{formatDate(date, { weekday: 'short' })}</span>
							<span class="day-number">{formatDate(date, { day: 'numeric' })}</span>
						</div>
						<div class="dinners">
							{#each dinners as dinner (dinner.id)}
								{@const note = dinnerNote(dinner, date)}
								<svelte:element
									this={canEdit ? 'button' : 'div'}
									type={canEdit ? 'button' : undefined}
									role={canEdit ? 'button' : undefined}
									class="dinner"
									onclick={canEdit
										? () => (sheet = { type: 'meal', meal: store.mealFor(dinner), dinner, date })
										: undefined}
								>
									<span class="title">{dinner.title}</span>
									{#if note}<span class="note">{note}</span>{/if}
								</svelte:element>
							{:else}
								{#if canEdit}
									<button
										type="button"
										class="dinner note"
										aria-label="Add dinner on {formatDate(date, { weekday: 'long' })}"
										onclick={() => (sheet = { type: 'dinner', planId: plan.id, day, date })}
										>Add dinner</button
									>
								{:else}
									<span class="note">Nothing planned</span>
								{/if}
							{/each}
						</div>
					</li>
				{/each}
			</ul>
			{#if canEdit}
				<div class="length">
					{#if plan.days < MAX_DAYS}
						<button
							type="button"
							class="link"
							onclick={() => store.savePlan({ ...plan, days: plan.days + 1 })}>Add a day</button
						>
					{/if}
					{#if plan.days > 1 && days.at(-1)?.dinners.length === 0}
						<button
							type="button"
							class="link"
							onclick={() => store.savePlan({ ...plan, days: plan.days - 1 })}
							>Remove last day</button
						>
					{/if}
				</div>
			{/if}
		</div>
	{:else if view === 'plan'}
		<div class="scroll-area">
			{#if store.plans}
				<p class="empty">
					{canEdit ? 'Pick a start day and plan a week of dinners.' : 'No plans yet.'}
				</p>
			{/if}
		</div>
	{:else}
		<ul class="scroll-area">
			{#each store.meals as meal (meal.id)}
				<li>
					<svelte:element
						this={canEdit ? 'button' : 'div'}
						type={canEdit ? 'button' : undefined}
						role={canEdit ? 'button' : undefined}
						class="meal"
						onclick={canEdit
							? () => (sheet = { type: 'meal', meal, dinner: null, date: null })
							: undefined}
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
				onclick={() => (sheet = { type: 'meal', meal: null, dinner: null, date: null })}
				>New meal</Button
			>
		</div>
	{:else if canEdit && store.plans?.length === 0}
		<div class="bottom-action">
			<Button
				style="width: 100%; min-height: var(--space-12)"
				onclick={() => (sheet = { type: 'start', plan: null })}>Start a plan</Button
			>
		</div>
	{:else if canEdit && plan && lastDay(plan) >= today && ingredients.length > 0}
		<div class="bottom-action">
			<Button
				style="width: 100%; min-height: var(--space-12)"
				onclick={() => (sheet = { type: 'groceries' })}>Add ingredients to {list.name}</Button
			>
		</div>
	{/if}
</div>

{#if sheet?.type === 'start'}
	<StartSheet
		current={sheet.plan?.startDate ?? null}
		suggested={suggestedStart}
		{today}
		onPick={(startDate) => finish('start', ({ plan }) => savePlan(plan, startDate))}
		onDelete={() => finish('start', ({ plan }) => plan && store.removePlan(plan.id))}
		onClose={close}
	/>
{:else if sheet?.type === 'dinner'}
	<DinnerSheet
		date={sheet.date}
		{today}
		meals={store.meals}
		onPick={(title, mealId) =>
			finish('dinner', ({ planId, day }) => store.addDinner(planId, day, title, mealId))}
		onClose={close}
	/>
{:else if sheet?.type === 'meal'}
	<MealSheet
		meal={sheet.meal}
		dinner={sheet.dinner}
		date={sheet.date}
		knownNames={store.knownNames}
		onSave={(name, ingredients) =>
			finish('meal', ({ meal, dinner }) =>
				store.saveMeal({
					id: meal?.id ?? null,
					name,
					ingredients,
					dinnerId: dinner?.id ?? null
				})
			)}
		onRemoveFromPlan={() => finish('meal', ({ dinner }) => dinner && store.removeDinner(dinner.id))}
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
	.plan-nav {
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

		&:disabled {
			visibility: hidden;
		}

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

	.plan-label {
		flex: 1;
		display: flex;
		flex-direction: column;
		align-items: center;
		font-size: var(--font-size-base);
		font-weight: var(--font-weight-semibold);
	}

	.link {
		padding: var(--space-2);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
		text-decoration: underline;
		background: none;
		border: none;
		cursor: pointer;
	}

	.length {
		display: flex;
		gap: var(--space-3);
		padding: var(--space-2) 0;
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

	.dinners {
		flex: 1;
		min-width: 0;
	}

	.dinner,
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

	button.dinner,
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

	.dinner.note,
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
