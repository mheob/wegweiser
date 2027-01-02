/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { type ConfirmWeeksRequest, confirmWeeksSchema } from '@wegweiser/shared';

/** What a person entered for one week. */
interface WeekDraft {
	readonly defect: boolean;
	/** Kept while no defect is ticked, but only sent with one. */
	readonly note: string;
}

const UNTOUCHED: WeekDraft = { defect: false, note: '' };

/** By the Monday of each week the person touched. */
type WeekDrafts = ReadonlyMap<string, WeekDraft>;

const draftOfWeek = (drafts: WeekDrafts, week: string): WeekDraft => drafts.get(week) ?? UNTOUCHED;

/**
 * Checks the weeks against the schema of the API.
 *
 * @param weeks - The Mondays of the weeks to confirm.
 * @param drafts - What was entered for them.
 * @returns What to send, null with a problem or without a week; and the weeks whose note is refused.
 */
function checkWeeks(
	weeks: readonly string[],
	drafts: WeekDrafts,
): { readonly refused: ReadonlySet<string>; readonly weeks: ConfirmWeeksRequest['weeks'] | null } {
	const parsed = confirmWeeksSchema.safeParse({
		revision: 1,
		weeks: weeks.map((week) => {
			const { defect, note } = draftOfWeek(drafts, week);
			return { note: defect ? note : null, result: defect ? 'defect' : 'no_findings', week };
		}),
	});
	if (parsed.success) return { refused: new Set(), weeks: parsed.data.weeks };
	// The note is the only thing a person types for a week: a problem of the week is one of its note.
	const refused = parsed.error.issues.flatMap(({ path: [, index] }) => {
		const week = typeof index === 'number' ? weeks[index] : undefined;
		return week === undefined ? [] : [week];
	});
	return { refused: new Set(refused), weeks: null };
}

export type { WeekDraft, WeekDrafts };
export { checkWeeks, draftOfWeek };
