/** The states of a task, cost item or approval, as status chips show them. */
export const status = {
	'status.approved': 'Freigegeben',
	'status.awaitingApproval': 'Wartet auf Freigabe',
	'status.done': 'Erledigt',
	'status.draft': 'Entwurf',
	'status.inReview': 'In Prüfung',
	'status.overdue': 'Überfällig',
	'status.query': 'Rückfrage',
	'status.rejected': 'Abgelehnt',
} as const;
