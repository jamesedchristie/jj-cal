/** Helpers for whole dates as YYYY-MM-DD strings, which also sort correctly. */

import { Temporal } from 'temporal-polyfill';

export function sydneyToday(): string {
	return Temporal.Now.plainDateISO('Australia/Sydney').toString();
}

export function addDays(date: string, days: number): string {
	return Temporal.PlainDate.from(date).add({ days }).toString();
}

/** The Monday on or before `date`. */
export function weekStart(date: string): string {
	return addDays(date, 1 - Temporal.PlainDate.from(date).dayOfWeek);
}

export function formatDate(date: string, options: Intl.DateTimeFormatOptions): string {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-AU', { ...options, timeZone: 'UTC' });
}

/** "Today", "5 days ago", "3 weeks ago" — for dates up to and including today. */
export function timeAgo(date: string, today: string): string {
	const days = Temporal.PlainDate.from(date).until(today).days;
	if (days <= 0) return 'Today';
	if (days === 1) return 'Yesterday';
	if (days < 14) return `${days} days ago`;
	if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
	return `${Math.floor(days / 30)} months ago`;
}
