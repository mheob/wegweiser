import type { Messages } from '#/i18n/translator';

export const projects = {
	'projects.problem.archived':
		'The project is archived. Changes are possible only after restoring it.',
	'projects.problem.lastSection': 'A project needs at least one section.',
	'projects.problem.sectionNotEmpty':
		'The section still has tasks. Please choose where to move them.',
} satisfies Partial<Messages>;
