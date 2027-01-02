/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
// What is typed about an outage.
import {
	MAX_OUTAGE_TEXT,
	type MessageKey,
	type MessageParams,
	type Outage,
	outageSchema,
} from '@wegweiser/shared';

interface OutageDraft {
	readonly from: string;
	readonly fromTime: string;
	readonly until: string;
	readonly untilTime: string;
	readonly text: string;
}

type OutageField = 'from' | 'text' | 'until';

interface OutageProblem {
	readonly key: MessageKey;
	readonly params?: MessageParams;
}

const PROBLEMS: Readonly<Record<OutageField, OutageProblem>> = {
	from: { key: 'maintenance.dialog.dateError' },
	text: { key: 'maintenance.dialog.outageTextError', params: { max: MAX_OUTAGE_TEXT } },
	until: { key: 'maintenance.dialog.dateError' },
};

/**
 * @param outage - The stored outage, if there is one.
 * @returns The form for it.
 */
function outageDraftOf(outage: Outage | null): OutageDraft {
	return {
		from: outage?.from.date ?? '',
		fromTime: outage?.from.time ?? '',
		text: outage?.text ?? '',
		until: outage?.until?.date ?? '',
		untilTime: outage?.until?.time ?? '',
	};
}

/**
 * @param issues - What the schema found.
 * @returns The problem of each field.
 */
function problemsOf(
	issues: readonly { readonly code?: string; readonly path: readonly PropertyKey[] }[],
): ReadonlyMap<OutageField, OutageProblem> {
	const problems = new Map<OutageField, OutageProblem>();
	for (const { code, path } of issues) {
		const [field] = path;
		if (field === 'from' || field === 'text' || field === 'until') {
			problems.set(field, PROBLEMS[field]);
		} else if (code === 'custom') {
			// The one rule of the outage as a whole.
			problems.set('until', { key: 'maintenance.dialog.outageEndError' });
		}
	}
	return problems;
}

/**
 * @param draft - The form.
 * @returns The outage, or the problem of each field.
 */
function checkOutage(draft: OutageDraft): {
	outage: Outage | null;
	problems: ReadonlyMap<OutageField, OutageProblem>;
} {
	const { from, fromTime, text, until, untilTime } = draft;
	const hasEnd = until !== '' || untilTime !== '';
	const parsed = outageSchema.safeParse({
		from: { date: from, time: fromTime === '' ? null : fromTime },
		text,
		until: hasEnd ? { date: until, time: untilTime === '' ? null : untilTime } : null,
	});
	if (parsed.success) return { outage: parsed.data, problems: new Map() };
	return { outage: null, problems: problemsOf(parsed.error.issues) };
}

export type { OutageDraft, OutageField };
export { checkOutage, outageDraftOf };
