<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import { itemKey } from '#lib/item-order.ts';
	import { formatDate } from '#lib/week.ts';
	import { tick, untrack } from 'svelte';
	import type { Dinner, Meal } from './meals-store.svelte';

	interface Props {
		/** null when creating one */
		meal: Meal | null;
		/** The dinner it was opened from, if any */
		dinner: Dinner | null;
		/** The day that dinner is planned for */
		date: string | null;
		knownNames: string[];
		onSave: (name: string, ingredients: string[]) => void;
		onRemoveFromPlan: () => void;
		onDelete: () => void;
		onClose: () => void;
	}

	let { meal, dinner, date, knownNames, onSave, onRemoveFromPlan, onDelete, onClose }: Props =
		$props();

	// Editing a draft: later refreshes mustn't overwrite what's being typed
	let name = $state(untrack(() => meal?.name ?? dinner?.title ?? ''));
	let ingredients = $state(untrack(() => [...(meal?.ingredients ?? [])]));
	let text = $state('');
	let inputEl = $state<HTMLInputElement>();

	const taken = $derived(new Set(ingredients.map(itemKey)));
	const suggestions = $derived.by(() => {
		const query = itemKey(text);
		if (!query) return [];
		return knownNames
			.filter((n) => itemKey(n).startsWith(query) && !taken.has(itemKey(n)))
			.slice(0, 5);
	});

	function add(value: string) {
		for (const part of value.split(',')) {
			const ingredient = part.trim();
			if (ingredient && !taken.has(itemKey(ingredient))) ingredients.push(ingredient);
		}
		text = '';
		void tick().then(() => {
			inputEl?.focus();
			inputEl?.scrollIntoView({ block: 'nearest' });
		});
	}

	function save() {
		add(text); // include anything typed but not yet added
		if (name.trim()) onSave(name.trim(), $state.snapshot(ingredients));
	}
</script>

<BottomSheet title={meal ? 'Edit meal' : dinner ? dinner.title : 'New meal'} {onClose}>
	{#if dinner && !meal}
		<p class="hint">Add the ingredients to save this as a meal you can use again.</p>
	{/if}

	<label>
		<span class="label">Name</span>
		<input bind:value={name} maxlength="200" autocomplete="off" autocapitalize="sentences" />
	</label>

	<span class="label" id="ingredients-label">Ingredients</span>
	<ul aria-labelledby="ingredients-label">
		{#each ingredients as ingredient, i (itemKey(ingredient))}
			<li>
				<span>{ingredient}</span>
				<button
					type="button"
					class="remove"
					aria-label="Remove {ingredient}"
					onclick={() => ingredients.splice(i, 1)}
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
						<line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
					</svg>
				</button>
			</li>
		{/each}
	</ul>
	<form
		onsubmit={(e) => {
			e.preventDefault();
			add(text);
		}}
	>
		<input
			bind:this={inputEl}
			bind:value={text}
			placeholder="Add an ingredient…"
			aria-label="Add an ingredient"
			maxlength="200"
			autocomplete="off"
			autocapitalize="sentences"
		/>
	</form>
	{#if suggestions.length > 0}
		<div class="suggestions">
			{#each suggestions as s (s)}
				<!-- mousedown, so the input keeps focus and the keyboard stays up -->
				<button
					type="button"
					onmousedown={(e) => {
						e.preventDefault();
						add(s);
					}}>{s}</button
				>
			{/each}
		</div>
	{/if}

	{#if dinner && date}
		<button type="button" class="danger" onclick={onRemoveFromPlan}>
			Remove from {formatDate(date, { weekday: 'long' })}
		</button>
	{:else if meal}
		<button type="button" class="danger" onclick={onDelete}>Delete meal</button>
	{/if}

	{#snippet footer()}
		<Button style="flex: 1; min-height: var(--space-12)" disabled={!name.trim()} onclick={save}
			>Save</Button
		>
	{/snippet}
</BottomSheet>

<style>
	.hint {
		padding-bottom: var(--space-3);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}

	.label {
		display: block;
		padding-bottom: var(--space-1);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}

	label {
		display: block;
		padding-bottom: var(--space-4);
	}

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

	li {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: var(--space-10);
		padding-left: var(--space-1);
		border-bottom: 1px solid var(--color-border);

		&:last-child {
			margin-bottom: var(--space-3);
		}
	}

	.remove {
		display: flex;
		padding: var(--space-2);
		background: none;
		border: none;
		color: var(--color-text-subtle);
		cursor: pointer;

		svg {
			width: var(--space-5);
			height: var(--space-5);
		}
	}

	.suggestions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding-top: var(--space-2);

		button {
			padding: var(--space-2) var(--space-3);
			font-size: var(--font-size-sm);
			color: var(--color-text);
			background: var(--color-surface-sunken);
			border: 1px solid var(--color-border);
			border-radius: var(--radius-full);
			cursor: pointer;
		}
	}

	.danger {
		display: block;
		margin-top: var(--space-4);
		padding: var(--space-2) var(--space-1);
		font-size: var(--font-size-sm);
		color: var(--color-danger);
		background: none;
		border: none;
		cursor: pointer;
	}
</style>
