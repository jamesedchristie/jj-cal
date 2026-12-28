<script lang="ts">
	import { sortable } from '#lib/sortable.ts';
	import type { ListItem } from './list-store.svelte';

	interface Props {
		items: ListItem[];
		hint: string;
		onReorder: (ids: string[]) => void;
	}

	let { items, hint, onReorder }: Props = $props();
</script>

<div class="sort-area">
	<p class="hint">{hint}</p>
	<ul {@attach sortable({ onReorder: (ids) => onReorder(ids), wholeRow: true })}>
		{#each items as item (item.id)}
			<li data-id={item.id}>
				<span class="text">{item.text}</span>
				<span class="drag-handle" aria-hidden="true">
					<svg
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
					>
						<line x1="5" y1="9" x2="19" y2="9" />
						<line x1="5" y1="15" x2="19" y2="15" />
					</svg>
				</span>
			</li>
		{/each}
	</ul>
</div>

<style>
	.sort-area {
		flex: 1;
		overflow-y: auto;
		padding: 0 var(--space-4) var(--space-4);
	}

	.hint {
		padding: 0 var(--space-2) var(--space-3);
		font-size: var(--font-size-sm);
		font-family: var(--font-body);
		color: var(--color-text-muted);
	}

	ul {
		display: flex;
		flex-direction: column;
		padding: 0;
	}

	li {
		display: flex;
		align-items: stretch;
		min-height: var(--space-12);
		border-bottom: 1px solid var(--color-border);
		background: var(--color-bg);
		cursor: grab;
		user-select: none;
		-webkit-user-select: none;
		-webkit-touch-callout: none;
	}

	.text {
		flex: 1;
		min-width: 0;
		align-self: center;
		padding: var(--space-2);
		font-size: var(--font-size-base);
		font-family: var(--font-body);
		line-height: var(--line-height-normal);
		color: var(--color-text);
	}

	.drag-handle {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: center;
		width: var(--space-16);
		color: var(--color-text-muted);
		touch-action: none;

		svg {
			width: var(--size-icon-lg);
			height: var(--size-icon-lg);
		}
	}

	li:global(.drag-chosen) {
		background: var(--color-surface-sunken);
		box-shadow: var(--shadow-lg);
	}
</style>
