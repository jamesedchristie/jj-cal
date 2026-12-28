<script lang="ts">
	import BottomSheet from '#lib/components/BottomSheet.svelte';
	import Button from '#lib/components/Button.svelte';
	import { addDays, formatDate } from '#lib/week.ts';

	interface Props {
		/** The plan's current start day, or null for a new plan. */
		current: string | null;
		/** The first day not covered by an existing plan, if that's still to come. */
		suggested: string | null;
		today: string;
		onPick: (startDate: string) => void;
		onDelete: () => void;
		onClose: () => void;
	}

	let { current, suggested, today, onPick, onDelete, onClose }: Props = $props();

	const first = $derived(current ? addDays(current, -3) : (suggested ?? today));
	const choices = $derived(Array.from({ length: 7 }, (_, i) => addDays(first, i)));
	let other = $state('');

	function note(date: string): string | null {
		if (date === current) return 'Current';
		if (date === today) return 'Today';
		if (date === addDays(today, 1)) return 'Tomorrow';
		if (!current && date === suggested) return 'After your last plan';
		return null;
	}
</script>

<BottomSheet title={current ? 'Edit plan' : 'New plan'} {onClose}>
	<p class="hint">Which day does it start?</p>
	<ul>
		{#each choices as date (date)}
			<li>
				<button
					type="button"
					class="choice"
					aria-current={date === current || undefined}
					onclick={() => onPick(date)}
				>
					<span>{formatDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
					{#if note(date)}<span class="note">{note(date)}</span>{/if}
				</button>
			</li>
		{/each}
	</ul>
	<form
		onsubmit={(e) => {
			e.preventDefault();
			if (other) onPick(other);
		}}
	>
		<label for="other-date">Another day</label>
		<input id="other-date" type="date" bind:value={other} />
		<Button type="submit" disabled={!other}>{current ? 'Move' : 'Start'}</Button>
	</form>
	{#if current}
		<button type="button" class="danger" onclick={onDelete}>Delete plan</button>
	{/if}
</BottomSheet>

<style>
	.hint {
		padding-bottom: var(--space-2);
		font-size: var(--font-size-sm);
		color: var(--color-text-muted);
	}

	.choice {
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

		&[aria-current] {
			font-weight: var(--font-weight-semibold);
		}
	}

	.note {
		font-size: var(--font-size-sm);
		font-weight: var(--font-weight-normal);
		color: var(--color-text-muted);
	}

	form {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-1) 0;
	}

	input {
		flex: 1;
		min-width: 0;
		padding: var(--space-2) var(--space-3);
		font-size: var(--font-size-base);
		font-family: var(--font-body);
		color: var(--color-text);
		background: var(--color-surface-sunken);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-md);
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
