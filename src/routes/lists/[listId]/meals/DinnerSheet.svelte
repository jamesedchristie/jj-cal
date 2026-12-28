<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import { itemKey } from '#lib/item-order.ts';
	import { formatDate, timeAgo } from '#lib/week.ts';
	import type { Meal } from './meals-store.svelte';

	interface Props {
		date: string;
		today: string;
		meals: Meal[];
		onPick: (title: string, mealId: string | null) => void;
		onClose: () => void;
	}

	let { date, today, meals, onPick, onClose }: Props = $props();

	let text = $state('');
	const query = $derived(itemKey(text));
	const exact = $derived(meals.find((m) => itemKey(m.name) === query));

	// Longest since we had it first, so the top of the list is a source of ideas
	const matches = $derived(
		meals
			.filter((m) => itemKey(m.name).includes(query))
			.sort((a, b) => (a.lastHad ?? '').localeCompare(b.lastHad ?? ''))
	);

	// The autofocus attribute does nothing here: Svelte skips it while the button
	// that opened the sheet still has focus.
	const focus = (el: HTMLElement) => el.focus({ preventScroll: true });

	function submit(e: SubmitEvent) {
		e.preventDefault();
		if (exact) onPick(exact.name, exact.id);
		else if (query) onPick(text.trim(), null);
	}
</script>

<BottomSheet title={formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })} {onClose}>
	<form onsubmit={submit}>
		<input
			bind:value={text}
			placeholder="What’s for dinner?"
			aria-label="Dinner"
			maxlength="200"
			autocomplete="off"
			autocapitalize="sentences"
			{@attach focus}
		/>
		{#if query && !exact}
			<button type="submit" class="row new">Add “{text.trim()}”</button>
		{/if}
	</form>
	<ul>
		{#each matches as meal (meal.id)}
			<li>
				<button type="button" class="row" onclick={() => onPick(meal.name, meal.id)}>
					<span class="name">{meal.name}</span>
					{#if meal.lastHad}<span class="last">{timeAgo(meal.lastHad, today)}</span>{/if}
				</button>
			</li>
		{/each}
	</ul>
	{#if meals.length === 0 && !query}
		<p class="hint">Type a dinner. You can add its ingredients afterwards to reuse it.</p>
	{/if}
</BottomSheet>

<style>
	input {
		width: 100%;
		padding: var(--space-3);
		font-size: var(--font-size-base);
		color: var(--color-text);
		background: var(--color-surface-sunken);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
		outline: none;

		&:focus {
			border-color: var(--color-accent);
		}
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		width: 100%;
		min-height: var(--space-12);
		padding: var(--space-2) var(--space-1);
		font-size: var(--font-size-base);
		text-align: left;
		color: var(--color-text);
		background: none;
		border: none;
		border-bottom: 1px solid var(--color-border);
		cursor: pointer;
	}

	.new {
		font-weight: var(--font-weight-semibold);
	}

	.last {
		flex: none;
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}

	.hint {
		padding: var(--space-4) var(--space-1);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}
</style>
