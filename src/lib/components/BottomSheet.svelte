<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cubicOut } from 'svelte/easing';
	import { fade, fly } from 'svelte/transition';

	interface Props {
		title: string;
		onClose: () => void;
		children: Snippet;
		/** Pinned below the scrolling content. */
		footer?: Snippet;
	}

	let { title, onClose, children, footer }: Props = $props();

	// Float above the on-screen keyboard, and never grow past what's left visible
	let keyboardOffset = $state(0);
	let visibleHeight = $state<number | null>(null);
	$effect(() => {
		const vv = window.visualViewport;
		if (!vv) return;
		function update() {
			keyboardOffset = Math.max(0, window.innerHeight - vv!.height - vv!.offsetTop);
			visibleHeight = vv!.height;
		}
		update();
		vv.addEventListener('resize', update);
		vv.addEventListener('scroll', update);
		return () => {
			vv.removeEventListener('resize', update);
			vv.removeEventListener('scroll', update);
		};
	});
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onClose()} />

<div
	class="backdrop"
	transition:fade={{ duration: 150 }}
	onclick={onClose}
	role="presentation"
></div>
<div
	class="sheet"
	role="dialog"
	aria-modal="true"
	aria-label={title}
	style:bottom="{keyboardOffset}px"
	style:max-height={visibleHeight ? `${visibleHeight * 0.85}px` : undefined}
	transition:fly={{ y: 400, duration: 300, easing: cubicOut }}
>
	<div class="header">
		<h2>{title}</h2>
		<button type="button" class="close" aria-label="Close" onclick={onClose}>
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
	</div>
	<div class="content">{@render children()}</div>
	{#if footer}<div class="footer">{@render footer()}</div>{/if}
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		background: var(--color-overlay);
		z-index: var(--z-overlay);
	}

	.sheet {
		position: fixed;
		left: 0;
		right: 0;
		z-index: var(--z-modal);
		display: flex;
		flex-direction: column;
		max-width: var(--layout-max-width);
		margin: 0 auto;
		padding-bottom: calc(var(--space-4) + var(--safe-bottom));
		background: var(--color-surface);
		border-radius: var(--radius-xl) var(--radius-xl) 0 0;
		box-shadow: var(--shadow-sheet);
	}

	.header {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: var(--space-4) var(--space-2) var(--space-2) var(--space-4);
	}

	h2 {
		font-size: var(--font-size-lg);
		font-weight: var(--font-weight-bold);
	}

	.close {
		display: flex;
		padding: var(--space-2);
		background: none;
		border: none;
		color: var(--color-text-muted);
		cursor: pointer;

		svg {
			width: var(--space-6);
			height: var(--space-6);
		}
	}

	.content {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0 var(--space-4);
	}

	.footer {
		flex: none;
		display: flex;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4) 0;
	}
</style>
