import { encodeForm, offlineQueue, type FormSubmission } from '#lib/offline-queue.svelte.ts';
import { getLists } from './data.remote';

type List = Awaited<ReturnType<typeof getLists>>[number];

type NewListInput = { id: string; name: string; type: List['type'] };

export function createListsStore() {
	// Held for as long as the store lives: SvelteKit drops a query once nothing
	// references it, and reading `getX().current` in a $derived isn't a reference.
	const listsQuery = getLists();

	const offlineReleases = new Set<() => void>();

	$effect(() =>
		offlineQueue.onDrained(() => {
			void listsQuery.refresh();
			for (const release of offlineReleases) release();
			offlineReleases.clear();
		})
	);

	const lists = $derived<List[]>(listsQuery.current ?? []);
	const taskLists = $derived(lists.filter((l) => l.type === 'todo'));
	const otherLists = $derived(lists.filter((l) => l.type !== 'todo'));

	function dispatch({ element, submit }: FormSubmission, override: () => void) {
		if (!offlineQueue.online) {
			offlineQueue.enqueue(element.action, encodeForm(element));
			offlineReleases.add(override);
			return;
		}
		void submit().updates(override);
	}

	return {
		get lists() {
			return lists;
		},
		get taskLists() {
			return taskLists;
		},
		get otherLists() {
			return otherLists;
		},

		newListHandler(input: NewListInput) {
			return (ctx: FormSubmission) => {
				const optimistic: List = {
					id: input.id,
					name: input.name,
					type: input.type,
					role: 'owner',
					incompleteCount: 0,
					sortOrder: Date.now(),
					createdAt: new Date(),
					createdById: ''
				} as List;
				const override = listsQuery.withOverride((items) => [
					...items.filter((l) => l.id !== optimistic.id),
					optimistic
				]);
				dispatch(ctx, override);
			};
		},

		reorderHandler(orderedIds: string) {
			return (ctx: FormSubmission) => {
				const ids = orderedIds.split(',');
				const rank = new Map(ids.map((id, idx) => [id, idx]));
				const override = listsQuery.withOverride((items) =>
					[...items].sort((a, b) => {
						const ra = rank.get(a.id);
						const rb = rank.get(b.id);
						if (ra === undefined && rb === undefined) return 0;
						if (ra === undefined) return 1;
						if (rb === undefined) return -1;
						return ra - rb;
					})
				);
				dispatch(ctx, override);
			};
		}
	};
}

export type ListsStore = ReturnType<typeof createListsStore>;
