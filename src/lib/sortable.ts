import Sortable from 'sortablejs';

interface SortableOptions {
	onReorder: (orderedIds: string[]) => void;
	disabled?: boolean;
	/**
	 * Drag from anywhere on the row, not just the handle. On touch, the row needs
	 * a short hold so that a plain swipe still scrolls the list.
	 */
	wholeRow?: boolean;
}

const HANDLE = '.drag-handle';
const HOLD_MS = 150;

export function sortable(options: SortableOptions) {
	return (el: HTMLElement) => {
		if (options.disabled) return;

		const instance = new Sortable(el, {
			animation: 150,
			handle: options.wholeRow ? undefined : HANDLE,
			ghostClass: 'drag-ghost',
			chosenClass: 'drag-chosen',
			forceFallback: true, // required for touch
			delay: 0,
			delayOnTouchOnly: true,
			// Sortable's default is ~3px, so the natural wobble of a finger cancels
			// the hold and the drag never starts.
			touchStartThreshold: 8,
			scrollSensitivity: 60,
			onEnd() {
				const ids = [...el.querySelectorAll<HTMLElement>('[data-id]')]
					.map((n) => n.dataset.id!)
					.filter(Boolean);
				options.onReorder(ids);
			}
		});

		// The handle never scrolls (touch-action: none), so it can grab instantly.
		// Runs in the capture phase, before Sortable reads the delay.
		function setDelay(e: PointerEvent) {
			const onHandle = (e.target as Element).closest(HANDLE) !== null;
			instance.option('delay', onHandle ? 0 : HOLD_MS);
		}
		el.addEventListener('pointerdown', setDelay, { capture: true });

		return () => {
			el.removeEventListener('pointerdown', setDelay, { capture: true });
			instance.destroy();
		};
	};
}
