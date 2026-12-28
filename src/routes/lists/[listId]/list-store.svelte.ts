import { getToastService, ToastMessage } from '#lib/components/toast/toastService.svelte.ts';
import { rememberedIndex } from '#lib/item-order.ts';
import { encodeForm, offlineQueue, type FormSubmission } from '#lib/offline-queue.svelte.ts';
import { isEffectivelyComplete, type RecurrenceInterval } from '#lib/recurrence.ts';
import { getItemOrder, getItems } from './data.remote';

export type ListItem = {
	id: string;
	listId: string;
	text: string;
	completed: boolean;
	completedAt: Date | null;
	dueDate: string | null;
	sortOrder: number;
	createdAt: Date;
	createdById: string;
	assignedToId: string | null;
	recurrenceInterval: RecurrenceInterval | null;
};

type AddInput = {
	id: string;
	text: string;
	dueDate: string | null;
	assignedToId: string | null;
	recurrenceInterval: RecurrenceInterval | null;
};

export function createListStore(listId: string) {
	// Held for as long as the store lives: SvelteKit drops a query once nothing
	// references it, and reading `getX().current` in a $derived isn't a reference.
	const itemsQuery = getItems(listId);
	const orderQuery = getItemOrder(listId);

	const toast = getToastService();
	function showError(msg: string) {
		toast().show(new ToastMessage(msg, { type: 'error' }));
	}

	// Overrides applied while offline — released when the queue drains successfully.
	const offlineReleases = new Set<() => void>();

	$effect(() =>
		offlineQueue.onDrained(async () => {
			const releases = [...offlineReleases];
			offlineReleases.clear();
			// Wait for real state to land first. Releasing early makes offline-added
			// items vanish and reappear, which can leave the list rendered out of order.
			await Promise.allSettled([itemsQuery.refresh(), orderQuery.refresh()]);
			for (const release of releases) release();
		})
	);

	// Single source of truth: the remote query's cached value. Overrides applied
	// via withOverride flow through here automatically.
	const allItems = $derived<ListItem[]>(itemsQuery.current ?? []);
	const itemOrder = $derived(orderQuery.current);
	// Only read from event handlers, so subscribe here to have it loaded by then.
	$effect(() => void itemOrder);
	const incomplete = $derived(allItems.filter((t) => !isEffectivelyComplete(t)));
	const complete = $derived(allItems.filter((t) => isEffectivelyComplete(t)));
	const oneDayAgoMs = $derived(Date.now() - 24 * 60 * 60 * 1000);
	const recentlyCompleted = $derived(
		complete.filter((t) => t.completedAt && t.completedAt.getTime() > oneDayAgoMs)
	);
	const archivedCompleted = $derived(
		complete.filter((t) => !t.completedAt || t.completedAt.getTime() <= oneDayAgoMs)
	);

	// Optimistic mirror of the server's moveItemToRememberedSpot. Returns null when
	// the list doesn't remember this item, leaving placement to the caller.
	function placeInRememberedSpot(items: ListItem[], item: ListItem): ListItem[] | null {
		const others = items.filter((i) => i.id !== item.id);
		const active = others.filter((i) => !isEffectivelyComplete(i));
		const index = rememberedIndex(
			active.map((i) => i.text),
			item.text,
			itemOrder
		);
		if (index === null) return null;
		return [...active.toSpliced(index, 0, item), ...others.filter(isEffectivelyComplete)];
	}

	// Submits the form online (tying the override to the submission) or, if
	// offline, keeps the override alive and enqueues the raw form for replay.
	function dispatch({ element, submit }: FormSubmission, override: () => void, errorMsg: string) {
		if (!offlineQueue.online) {
			offlineQueue.enqueue(element.action, encodeForm(element));
			offlineReleases.add(override);
			return;
		}
		submit()
			.updates(override)
			.then((ok) => {
				if (!ok) showError(errorMsg);
			});
	}

	return {
		get items() {
			return allItems;
		},
		get incomplete() {
			return incomplete;
		},
		get recentlyCompleted() {
			return recentlyCompleted;
		},
		get archivedCompleted() {
			return archivedCompleted;
		},

		toggleHandler(itemId: string, completed: boolean) {
			return (ctx: FormSubmission) => {
				const override = itemsQuery.withOverride((items) => {
					const next = items.map((i) =>
						i.id === itemId ? { ...i, completed, completedAt: completed ? new Date() : null } : i
					);
					const item = next.find((i) => i.id === itemId);
					if (completed || !item) return next;
					return placeInRememberedSpot(next, item) ?? next;
				});
				dispatch(ctx, override, 'Failed to update item');
			};
		},

		removeHandler(itemId: string) {
			return (ctx: FormSubmission) => {
				const override = itemsQuery.withOverride((items) => items.filter((i) => i.id !== itemId));
				dispatch(ctx, override, 'Failed to delete item');
			};
		},

		editHandler(itemId: string, newText: string) {
			return (ctx: FormSubmission) => {
				const override = itemsQuery.withOverride((items) =>
					items.map((i) => (i.id === itemId ? { ...i, text: newText } : i))
				);
				dispatch(ctx, override, 'Failed to save');
			};
		},

		addHandler(input: AddInput) {
			return (ctx: FormSubmission) => {
				const optimistic: ListItem = {
					id: input.id,
					listId,
					text: input.text,
					completed: false,
					completedAt: null,
					dueDate: input.dueDate,
					assignedToId: input.assignedToId,
					recurrenceInterval: input.recurrenceInterval,
					sortOrder: Date.now(),
					createdAt: new Date(),
					createdById: ''
				};
				// Upsert-by-id so drain-then-refresh can't briefly duplicate the item
				// if the server ends up with the same id the form sent.
				const override = itemsQuery.withOverride(
					(items) =>
						placeInRememberedSpot(items, optimistic) ?? [
							...items.filter((i) => i.id !== optimistic.id),
							optimistic
						]
				);
				dispatch(ctx, override, 'Failed to add item');
			};
		},

		reorderHandler(orderedIds: string) {
			return (ctx: FormSubmission) => {
				const ids = orderedIds.split(',');
				const rank = new Map(ids.map((id, idx) => [id, idx]));
				const override = itemsQuery.withOverride((items) => {
					const reordered = [...items].sort((a, b) => {
						const ra = rank.get(a.id);
						const rb = rank.get(b.id);
						if (ra === undefined && rb === undefined) return 0;
						if (ra === undefined) return 1;
						if (rb === undefined) return -1;
						return ra - rb;
					});
					return reordered;
				});
				dispatch(ctx, override, 'Failed to reorder');
			};
		}
	};
}

export type ListStore = ReturnType<typeof createListStore>;
