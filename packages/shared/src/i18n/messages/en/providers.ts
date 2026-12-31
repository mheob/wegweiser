import type { Messages } from '#/i18n/translator';

export const providers = {
	'providers.archived': 'Archived',
	'providers.column.company': 'Company',
	'providers.column.phone': 'Phone',
	'providers.column.trades': 'Trades',
	'providers.count': '{count, plural, one {# service provider} other {# service providers}}',
	'providers.empty': 'No service providers have been added yet.',
	'providers.filter.archived': 'Show archived',
	'providers.filter.search': 'Search company, trade or contact',
	'providers.filter.trade': 'Trade',
	'providers.filter.tradeAll': 'All trades',
	'providers.heading': 'Service providers',
	'providers.loading': 'Loading the service providers.',
	'providers.noMatch': 'No service provider matches the search and filters.',
	'providers.noMatchArchived':
		'No service provider matches the search and filters. There are matches among the archived ones.',
	'providers.notGiven': 'Not given',
	'providers.overline': 'Advisory board',
	'providers.problem.forbidden': 'You do not have the right to do that.',
	'providers.problem.load': 'The service providers could not be loaded.',
} satisfies Partial<Messages>;
