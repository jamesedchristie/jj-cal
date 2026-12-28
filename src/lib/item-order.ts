/**
 * Remembered item order for lists (e.g. the lap of the supermarket).
 *
 * Each list keeps an array of item names in the order the user last dragged
 * them into. It outlives the items themselves, so re-adding "Milk" next week
 * puts it back in the same spot. Shared by the server (source of truth) and the
 * client (optimistic placement) so both agree on where an item lands.
 */

import type { ListType } from '#lib/server/db/schema.ts';

/** Todo items are one-offs, so remembering where they sat isn't useful. */
export function remembersOrder(type: ListType): boolean {
	return type !== 'todo';
}

/** "Milk", " milk " and "MILK" are the same item as far as ordering goes. */
export function itemKey(text: string): string {
	return text.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Where `text` belongs among `texts` (the other items currently showing), or
 * null if the remembered order has nothing to say about it.
 */
export function rememberedIndex(
	texts: string[],
	text: string,
	order: string[] | null | undefined
): number | null {
	if (!order) return null;
	const rank = new Map(order.map((key, i) => [key, i]));
	const target = rank.get(itemKey(text));
	if (target === undefined) return null;

	// Closest remembered neighbour on each side. Going by neighbours rather than
	// "first item with a higher rank" copes with unknown items in the mix.
	let before = { rank: -1, index: -1 };
	let after = { rank: Infinity, index: -1 };
	texts.forEach((t, index) => {
		const r = rank.get(itemKey(t));
		if (r === undefined) return;
		if (r <= target) {
			if (r >= before.rank) before = { rank: r, index };
		} else if (r < after.rank) {
			after = { rank: r, index };
		}
	});

	if (before.index !== -1) return before.index + 1;
	if (after.index !== -1) return after.index;
	return null;
}

/**
 * Fold the order just seen on screen into the remembered order. Only the names
 * that actually moved are relocated, so items not on the list this week keep
 * their place relative to everything else.
 */
export function learnOrder(order: string[] | null | undefined, texts: string[]): string[] {
	const seen = [...new Set(texts.map(itemKey))];
	const rank = new Map((order ?? []).map((key, i) => [key, i]));
	const anchors = longestIncreasing(
		seen.filter((key) => rank.has(key)),
		(key) => rank.get(key)!
	);

	const moved = new Set(seen.filter((key) => !anchors.includes(key)));
	const next = (order ?? []).filter((key) => !moved.has(key));

	seen.forEach((key, i) => {
		if (!moved.has(key)) return;
		let at = next.length;
		if (i > 0) at = next.indexOf(seen[i - 1]) + 1;
		else if (anchors.length > 0) at = next.indexOf(anchors[0]);
		next.splice(at, 0, key);
	});
	return next;
}

/** Longest subsequence of `keys` whose ranks increase — the ones that didn't move. */
function longestIncreasing(keys: string[], rankOf: (key: string) => number): string[] {
	const length = keys.map(() => 1);
	const previous = keys.map(() => -1);
	let best = -1;
	for (let i = 0; i < keys.length; i++) {
		for (let j = 0; j < i; j++) {
			if (rankOf(keys[j]) < rankOf(keys[i]) && length[j] + 1 > length[i]) {
				length[i] = length[j] + 1;
				previous[i] = j;
			}
		}
		if (best === -1 || length[i] > length[best]) best = i;
	}
	const out: string[] = [];
	for (let i = best; i !== -1; i = previous[i]) out.unshift(keys[i]);
	return out;
}
