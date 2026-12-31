/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import {
	type AmountChange,
	formatCents,
	type Locale,
	type TaskDetail,
	type TaskEvent,
	type Translator,
} from '@wegweiser/shared';

/** An entry of the history: an event of the task, or a change of an amount. */
type HistoryEntry =
	| { readonly amount: AmountChange; readonly key: string }
	| { readonly event: TaskEvent; readonly key: string };

const timeOf = (entry: HistoryEntry): number =>
	Date.parse('event' in entry ? entry.event.at : entry.amount.at);

/**
 * @param task - A task.
 * @returns Its events and the changes of its amounts by time. The two are stored apart, so their ids
 *   can be equal: the keys are not.
 */
function historyEntries(task: TaskDetail): HistoryEntry[] {
	const { amountHistory, history } = task;
	const entries: HistoryEntry[] = [
		...history.map((event) => ({ event, key: `event-${event.id}` })),
		...amountHistory.map((amount) => ({ amount, key: `amount-${amount.id}` })),
	];
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return entries.sort((first, second) => timeOf(first) - timeOf(second));
}

/**
 * @param change - The change of an amount.
 * @param params - Who changed it and when, as shown.
 * @param t - The translator of the language shown.
 * @param locale - That language.
 * @returns The entry in words.
 */
// oxlint-disable-next-line max-params -- the change, what every entry names, and the language
function amountChangeText(
	change: AmountChange,
	params: Readonly<{ actor: string; date: string }>,
	t: Translator,
	locale: Locale,
): string {
	const { after, before, field } = change;
	const amount = (cents: number | null): string =>
		cents === null ? t('tasks.history.amountNone') : formatCents(cents, locale);
	const values = { ...params, after: amount(after), before: amount(before) };
	return field === null
		? t('tasks.history.amountGone', values)
		: t('tasks.history.amount', { ...values, field });
}

export { amountChangeText, historyEntries };
