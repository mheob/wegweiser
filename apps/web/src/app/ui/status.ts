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
	readonly label: string;
	/** The `wg-chip--…` color variant of `bundle.css`. */
	readonly variant: 'danger' | 'info' | 'neutral' | 'success' | 'warning';
}

export const STATUS_META: Readonly<Record<StatusKind, StatusMeta>> = {
	approved: { icon: 'check-circle', label: 'Freigegeben', variant: 'success' },
	'awaiting-approval': { icon: 'hourglass', label: 'Wartet auf Freigabe', variant: 'warning' },
	done: { icon: 'check', label: 'Erledigt', variant: 'neutral' },
	draft: { icon: 'circle-dashed', label: 'Entwurf', variant: 'neutral' },
	'in-review': { icon: 'eye', label: 'In Prüfung', variant: 'info' },
	overdue: { icon: 'clock', label: 'Überfällig', variant: 'danger' },
	query: { icon: 'message', label: 'Rückfrage', variant: 'warning' },
	rejected: { icon: 'x-circle', label: 'Abgelehnt', variant: 'danger' },
};
