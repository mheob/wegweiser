import type { MessageKey } from '@wegweiser/shared';

import type { IconName } from '#/ui/icon-names';

/** The states of a task, cost item or approval, as status chips show them. */
export type StatusKind =
	| 'approved'
	| 'awaiting-approval'
	| 'done'
	| 'draft'
	| 'in-review'
	| 'overdue'
	| 'query'
	| 'rejected';

/** How a status is shown: always icon and word, never color alone (`docs/agents/ui.md`). */
export interface StatusMeta {
	readonly icon: IconName;
	/** The message of the word the chip shows. */
	readonly labelKey: MessageKey;
	/** The `wg-chip--…` color variant of `bundle.css`. */
	readonly variant: 'danger' | 'info' | 'neutral' | 'success' | 'warning';
}

export const STATUS_META: Readonly<Record<StatusKind, StatusMeta>> = {
	approved: { icon: 'check-circle', labelKey: 'status.approved', variant: 'success' },
	'awaiting-approval': {
		icon: 'hourglass',
		labelKey: 'status.awaitingApproval',
		variant: 'warning',
	},
	done: { icon: 'check', labelKey: 'status.done', variant: 'neutral' },
	draft: { icon: 'circle-dashed', labelKey: 'status.draft', variant: 'neutral' },
	'in-review': { icon: 'eye', labelKey: 'status.inReview', variant: 'info' },
	overdue: { icon: 'clock', labelKey: 'status.overdue', variant: 'danger' },
	query: { icon: 'message', labelKey: 'status.query', variant: 'warning' },
	rejected: { icon: 'x-circle', labelKey: 'status.rejected', variant: 'danger' },
};
