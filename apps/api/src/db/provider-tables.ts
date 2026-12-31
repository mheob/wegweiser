import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { users } from '#/db/auth-tables';

// The service providers of the board and the property management, with their trades and contacts.

export const serviceProviders = pgTable('service_providers', {
	id: uuid('id').primaryKey().defaultRandom(),
	// Not unique: the web app points out a name that exists already.
	company: text('company').notNull(),
	phone: text('phone'),
	email: text('email'),
	address: text('address'),
	note: text('note'),
	// Goes up with every change; a save based on an older one is refused.
	revision: integer('revision').notNull().default(1),
	createdBy: uuid('created_by')
		.notNull()
		.references(() => users.id),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
	// Null while the provider is in use.
	archivedAt: timestamp('archived_at', { withTimezone: true }),
});

export const serviceProviderTrades = pgTable(
	'service_provider_trades',
	{
		providerId: uuid('provider_id')
			.notNull()
			.references(() => serviceProviders.id, { onDelete: 'cascade' }),
		trade: text('trade').notNull(),
		// From 0 within the provider.
		position: integer('position').notNull(),
	},
	(table) => [
		// Only a net against the same text twice. `sameName` decides which trades are the same; `lower()`
		// would equate letters that it keeps apart, such as the Turkish I with and without a dot.
		uniqueIndex('service_provider_trades_trade_idx').on(table.providerId, table.trade),
	],
);

export const serviceProviderContacts = pgTable(
	'service_provider_contacts',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		providerId: uuid('provider_id')
			.notNull()
			.references(() => serviceProviders.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		// What the person does at the company.
		role: text('role'),
		phone: text('phone'),
		email: text('email'),
		// From 0 within the provider.
		position: integer('position').notNull(),
	},
	(table) => [index('service_provider_contacts_provider_id_idx').on(table.providerId)],
);
