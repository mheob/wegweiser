import type { Messages } from '#/i18n/translator';

export const status = {
	'status.approved': 'Approved',
	'status.awaitingApproval': 'Awaiting approval',
	'status.done': 'Done',
	'status.draft': 'Draft',
	'status.inReview': 'In review',
	'status.overdue': 'Overdue',
	'status.query': 'Question',
	'status.rejected': 'Rejected',
} satisfies Partial<Messages>;
