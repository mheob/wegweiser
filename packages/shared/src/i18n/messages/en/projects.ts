import type { Messages } from '#/i18n/translator';

export const projects = {
	'projects.archived': 'Archived',
	'projects.cancel': 'Cancel',
	'projects.create': 'Create project',
	'projects.created': 'The project {name} has been created.',
	'projects.defaultSection.done': 'Done',
	'projects.defaultSection.inProgress': 'In progress',
	'projects.defaultSection.todo': 'To do',
	'projects.dialog.action': 'Create',
	'projects.dialog.nameError': 'Please enter a name.',
	'projects.dialog.nameLabel': 'Project name',
	'projects.dialog.title': 'Create project',
	'projects.empty.creator': 'There are no projects yet. Create the first one.',
	'projects.empty.reader':
		'There are no projects for you yet. Once you have access to a project, it appears here.',
	'projects.heading': 'Projects',
	'projects.loading': 'Loading the projects.',
	'projects.openTasks': '{count, plural, =0 {No open task} one {# open task} other {# open tasks}}',
	'projects.overline': 'Advisory board',
	'projects.page.archived': 'This project is archived. You can only view the tasks.',
	'projects.page.loading': 'Loading the project.',
	'projects.page.outdated': 'The project could not be loaded again. You see the last state.',
	'projects.page.overline': 'Project',
	'projects.page.retry': 'Load again',
	'projects.problem.archived':
		'The project is archived. Changes are possible only after restoring it.',
	'projects.problem.forbidden': 'You do not have the right to do that.',
	'projects.problem.lastSection': 'A project needs at least one section.',
	'projects.problem.notFound': 'This no longer exists. The view is loaded again.',
	'projects.problem.other': 'That did not work. Please try again.',
	'projects.problem.sectionNotEmpty':
		'The section still has tasks. Please choose where to move them.',
} satisfies Partial<Messages>;
