<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import { formatDate } from '#lib/week.ts';
	import type { Ingredient } from './meals-store.svelte';

	interface Props {
		listName: string;
		ingredients: Ingredient[];
		onAdd: (names: string[]) => void;
		onClose: () => void;
	}

	let { listName, ingredients, onAdd, onClose }: Props = $props();

	// Explicit choices only; anything untouched follows the default
	let choices = $state<Record<string, boolean>>({});
	const isTicked = (i: Ingredient) => !i.onList && (choices[i.key] ?? !(i.boughtAt || i.past));
	const chosen = $derived(ingredients.filter(isTicked));

	const sydneyDay = (d: Date) =>
		formatDate(new Intl.DateTimeFormat('en-CA', { timeZone: 'Australia/Sydney' }).format(d), {
			weekday: 'long'
		});

	function note(i: Ingredient): string {
		if (i.onList) return 'Already on the list';
		if (i.boughtAt) return `Ticked off ${sydneyDay(i.boughtAt)}`;
		return i.past ? `Already had ${i.meals.join(', ')}` : i.meals.join(', ');
	}
</script>

<BottomSheet title="Add to {listName}" {onClose}>
	<p class="hint">Untick anything you already have.</p>
	<ul>
		{#each ingredients as ingredient (ingredient.key)}
			<li>
				<label class:muted={ingredient.onList}>
					<input
						type="checkbox"
						checked={ingredient.onList || isTicked(ingredient)}
						disabled={ingredient.onList}
						onchange={(e) => (choices[ingredient.key] = e.currentTarget.checked)}
					/>
					<span class="text">{ingredient.text}</span>
					<span class="note">{note(ingredient)}</span>
				</label>
			</li>
		{/each}
	</ul>

	{#snippet footer()}
		<Button
			style="flex: 1; min-height: var(--space-12)"
			disabled={chosen.length === 0}
			onclick={() => onAdd(chosen.map((i) => i.text))}
		>
			{chosen.length === 0
				? 'Nothing to add'
				: `Add ${chosen.length} ${chosen.length === 1 ? 'item' : 'items'}`}
		</Button>
	{/snippet}
</BottomSheet>

<style>
	.hint {
		padding-bottom: var(--space-2);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}

	label {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: var(--space-12);
		border-bottom: 1px solid var(--color-border);
		cursor: pointer;

		&.muted {
			color: var(--color-text-subtle);
			cursor: default;
		}
	}

	input {
		flex: none;
		width: var(--space-5);
		height: var(--space-5);
		margin: 0;
		accent-color: var(--color-primary);
	}

	.text {
		flex: 1;
		min-width: 0;
		font-size: var(--font-size-base);
	}

	.note {
		max-width: 50%;
		font-size: var(--font-size-xs);
		text-align: right;
		color: var(--color-text-muted);
	}
</style>
