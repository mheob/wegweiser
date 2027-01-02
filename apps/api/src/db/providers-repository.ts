import { sameName } from '@wegweiser/shared';
import { and, asc, countDistinct, eq, inArray, isNull, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import type { Db } from '#/db/client';
import { isForeignKeyViolation } from '#/db/errors';
import {
	customFieldValues,
	maintenanceEntries,
	serviceProviderContacts,
	serviceProviderTrades,
	serviceProviders,
	tasks,
} from '#/db/schema';
import type { TaskRecord } from '#/db/tasks-repository';

/** The foreign keys that keep a provider while a task or a maintenance entry names it. */
const NAMING_A_PROVIDER = [
	'custom_field_values_provider_id_service_providers_id_fk',
	'maintenance_entries_provider_id_service_providers_id_fk',
];

interface ContactRecord {
	readonly name: string;
	readonly role: string | null;
	readonly phone: string | null;
	readonly email: string | null;
}

/** What a person saves of a provider, always as a whole. */
interface ProviderFields {
	readonly company: string;
	readonly phone: string | null;
	readonly email: string | null;
	readonly address: string | null;
	readonly note: string | null;
	/** In their order. */
	readonly trades: readonly string[];
	/** In their order. */
	readonly contacts: readonly ContactRecord[];
}

/** What decides whether a change of a provider goes through. */
interface ProviderState {
	readonly revision: number;
	/** Null while the provider is in use. */
	readonly archivedAt: Readonly<Date> | null;
}

interface ProviderRecord extends ProviderFields, ProviderState {
	readonly id: string;
}

interface NewProvider {
	readonly fields: ProviderFields;
	readonly createdBy: string;
	readonly createdAt: Readonly<Date>;
}

/** What everyone who sees a task may know of its provider: never the contact details. */
interface ProviderName {
	readonly id: string;
	readonly company: string;
	readonly archived: boolean;
}

/** A task or sub-task that names a provider in a field. */
interface TaskOfProvider extends Pick<
	TaskRecord,
	'completedAt' | 'due' | 'id' | 'name' | 'priority' | 'projectId'
> {
	/** Null for a task that is no sub-task. */
	readonly parentName: string | null;
}

/** The data access of service providers. Every id must be a UUID. */
interface ProvidersRepository {
	/**
	 * Runs `fn` in one transaction, with a repository of that transaction.
	 *
	 * @returns What `fn` returns, after the commit.
	 */
	readonly transaction: <T>(fn: (repository: ProvidersRepository) => Promise<T>) => Promise<T>;
	/** @returns Every provider, archived ones too, unsorted. */
	readonly list: () => Promise<ProviderRecord[]>;
	/** @returns The provider, or `null`. */
	readonly findById: (providerId: string) => Promise<ProviderRecord | null>;
	/**
	 * Makes other transactions that lock the same provider wait until this one ends. Only inside
	 * `transaction`.
	 *
	 * @returns The provider's state, or `null` when there is none.
	 */
	readonly lock: (providerId: string) => Promise<ProviderState | null>;
	/**
	 * Keeps the provider from being changed, archived or deleted until this transaction ends, while
	 * others may choose it too. Only inside `transaction`, after the lock of the project or of the
	 * maintenance entry.
	 *
	 * @returns Whether it can be chosen: there is such a provider, and it is not archived.
	 */
	readonly lockForChoice: (providerId: string) => Promise<boolean>;
	/** @returns The names of these providers, unsorted. */
	readonly names: (providerIds: readonly string[]) => Promise<ProviderName[]>;
	/** @returns The names of all that are not archived, unsorted. */
	readonly activeNames: () => Promise<Pick<ProviderName, 'company' | 'id'>[]>;
	/** @returns The tasks of these projects that name the provider, once each, unsorted. */
	readonly tasksOf: (
		providerId: string,
		projectIds: readonly string[],
	) => Promise<TaskOfProvider[]>;
	/**
	 * @returns How many open tasks of these projects name each provider, by its id; one without any is
	 *   left out.
	 */
	readonly openTaskCounts: (projectIds: readonly string[]) => Promise<Map<string, number>>;
	/** @returns Whether any task or maintenance entry names the provider, whoever may see it. */
	readonly isInUse: (providerId: string) => Promise<boolean>;
	/**
	 * @param exceptId - A provider to leave out, or `null` for none.
	 * @returns The trades of all others, archived ones too, those of the oldest provider first.
	 */
	readonly tradesInUse: (exceptId: string | null) => Promise<string[]>;
	/**
	 * Gives every other provider that has one of these trades, archived ones too, its new spelling,
	 * and raises its revision, so that a form opened before cannot bring the old one back. Only inside
	 * `transaction`.
	 *
	 * @param exceptId - The provider that is being saved.
	 * @param trades - The trades as they are spelled from now on.
	 */
	readonly respell: (exceptId: string, trades: readonly string[]) => Promise<void>;
	/**
	 * Only inside `transaction`.
	 *
	 * @returns The new provider's id.
	 */
	readonly create: (provider: NewProvider) => Promise<string>;
	/** Replaces every field, trade and contact and raises the revision. Only inside `transaction`. */
	readonly replace: (providerId: string, fields: ProviderFields) => Promise<void>;
	/**
	 * Raises the revision too.
	 *
	 * @param at - When the provider was archived, or `null` to bring it back.
	 */
	readonly setArchived: (providerId: string, at: Readonly<Date> | null) => Promise<void>;
	/** Its trades and contacts go with it. One that is still in use throws (`isStillNamed`). */
	readonly remove: (providerId: string) => Promise<void>;
}

/**
 * Whether `remove` failed because a task or a maintenance entry names the provider, also when it was
 * named after `isInUse` looked.
 *
 * @param error - Anything thrown.
 * @returns Whether it is the violation of one of their foreign keys.
 */
function isStillNamed(error: unknown): boolean {
	return NAMING_A_PROVIDER.some((constraint) => isForeignKeyViolation(error, constraint));
}

/** A provider without its trades and contacts. */
type ProviderRow = Omit<ProviderRecord, 'contacts' | 'trades'>;

/** A provider as `names` selects it. */
type NameRow = Pick<ProviderRow, 'archivedAt' | 'company' | 'id'>;

interface TradeRow {
	readonly providerId: string;
	readonly trade: string;
}

interface ContactRow extends ContactRecord {
	readonly providerId: string;
}

/** The revision after a change, counted by the database. */
const NEXT_REVISION = sql`${serviceProviders.revision} + 1`;

/**
 * @param db - The database, or a transaction.
 * @param providerId - The provider, or `null` for all.
 * @returns The providers with their trades and contacts, unsorted.
 */
async function readProviders(db: Db, providerId: string | null): Promise<ProviderRecord[]> {
	// The provider first: when a save comes in between, the answer holds an old revision with new
	// contacts, and a save based on it is refused. The other way round, it would drop contacts.
	const providers = await db
		.select({
			address: serviceProviders.address,
			archivedAt: serviceProviders.archivedAt,
			company: serviceProviders.company,
			email: serviceProviders.email,
			id: serviceProviders.id,
			note: serviceProviders.note,
			phone: serviceProviders.phone,
			revision: serviceProviders.revision,
		})
		.from(serviceProviders)
		.where(providerId === null ? undefined : eq(serviceProviders.id, providerId));
	const trades = await db
		.select({ providerId: serviceProviderTrades.providerId, trade: serviceProviderTrades.trade })
		.from(serviceProviderTrades)
		.where(providerId === null ? undefined : eq(serviceProviderTrades.providerId, providerId))
		.orderBy(asc(serviceProviderTrades.position));
	const contacts = await db
		.select({
			email: serviceProviderContacts.email,
			name: serviceProviderContacts.name,
			phone: serviceProviderContacts.phone,
			providerId: serviceProviderContacts.providerId,
			role: serviceProviderContacts.role,
		})
		.from(serviceProviderContacts)
		.where(providerId === null ? undefined : eq(serviceProviderContacts.providerId, providerId))
		.orderBy(asc(serviceProviderContacts.position));
	return providers.map((provider: ProviderRow) => ({
		address: provider.address,
		archivedAt: provider.archivedAt,
		company: provider.company,
		contacts: contacts
			.filter((row: ContactRow) => row.providerId === provider.id)
			.map(({ email, name, phone, role }: ContactRow) => ({ email, name, phone, role })),
		email: provider.email,
		id: provider.id,
		note: provider.note,
		phone: provider.phone,
		revision: provider.revision,
		trades: trades
			.filter((row: TradeRow) => row.providerId === provider.id)
			.map(({ trade }: TradeRow) => trade),
	}));
}

/**
 * @param tx - The transaction of the change.
 * @param providerId - A provider without trades and contacts.
 * @param fields - What to store for it.
 */
async function insertParts(tx: Db, providerId: string, fields: ProviderFields): Promise<void> {
	const trades = fields.trades.map((trade, position) => ({ position, providerId, trade }));
	const contacts = fields.contacts.map(({ email, name, phone, role }, position) => ({
		email,
		name,
		phone,
		position,
		providerId,
		role,
	}));
	// Drizzle refuses an insert without rows.
	if (trades.length > 0) await tx.insert(serviceProviderTrades).values(trades);
	if (contacts.length > 0) await tx.insert(serviceProviderContacts).values(contacts);
}

/**
 * @param fields - A provider.
 * @returns Its own columns, without trades and contacts.
 */
function columnsOf(fields: ProviderFields): Omit<ProviderFields, 'contacts' | 'trades'> {
	const { address, company, email, note, phone } = fields;
	return { address, company, email, note, phone };
}

/**
 * Creates the repository on a database, or on a transaction of the caller.
 *
 * @param db - The database.
 * @returns The repository.
 */
function createProvidersRepository(db: Db): ProvidersRepository {
	return {
		async activeNames() {
			return db
				.select({ company: serviceProviders.company, id: serviceProviders.id })
				.from(serviceProviders)
				.where(isNull(serviceProviders.archivedAt));
		},

		async create({ createdAt, createdBy, fields }) {
			const [{ id }] = await db
				.insert(serviceProviders)
				.values({ ...columnsOf(fields), createdAt, createdBy })
				.returning({ id: serviceProviders.id });
			await insertParts(db, id, fields);
			return id;
		},

		async findById(providerId) {
			const found = await readProviders(db, providerId);
			return found.at(0) ?? null;
		},

		async isInUse(providerId) {
			const values = await db
				.select({ taskId: customFieldValues.taskId })
				.from(customFieldValues)
				.where(eq(customFieldValues.providerId, providerId))
				.limit(1);
			if (values.length > 0) return true;
			const entries = await db
				.select({ id: maintenanceEntries.id })
				.from(maintenanceEntries)
				.where(eq(maintenanceEntries.providerId, providerId))
				.limit(1);
			return entries.length > 0;
		},

		async list() {
			return readProviders(db, null);
		},

		async lock(providerId) {
			const rows = await db
				.select({
					archivedAt: serviceProviders.archivedAt,
					revision: serviceProviders.revision,
				})
				.from(serviceProviders)
				.where(eq(serviceProviders.id, providerId))
				.for('update');
			return rows.at(0) ?? null;
		},

		async lockForChoice(providerId) {
			const rows = await db
				.select({ archivedAt: serviceProviders.archivedAt })
				.from(serviceProviders)
				.where(eq(serviceProviders.id, providerId))
				.for('share');
			return rows.some(({ archivedAt }: Pick<ProviderRow, 'archivedAt'>) => archivedAt === null);
		},

		async names(providerIds) {
			const rows = await db
				.select({
					archivedAt: serviceProviders.archivedAt,
					company: serviceProviders.company,
					id: serviceProviders.id,
				})
				.from(serviceProviders)
				.where(inArray(serviceProviders.id, [...providerIds]));
			return rows.map(({ archivedAt, company, id }: NameRow) => ({
				archived: archivedAt !== null,
				company,
				id,
			}));
		},

		async openTaskCounts(projectIds) {
			const rows = await db
				.select({
					// A task can name a provider in several fields.
					open: countDistinct(tasks.id),
					// Of the provider, as the column of the value can be null.
					providerId: serviceProviders.id,
				})
				.from(customFieldValues)
				.innerJoin(serviceProviders, eq(serviceProviders.id, customFieldValues.providerId))
				.innerJoin(tasks, eq(tasks.id, customFieldValues.taskId))
				.where(and(isNull(tasks.completedAt), inArray(tasks.projectId, [...projectIds])))
				.groupBy(serviceProviders.id);
			return new Map(rows.map(({ open, providerId }) => [providerId, open]));
		},

		async remove(providerId) {
			await db.delete(serviceProviders).where(eq(serviceProviders.id, providerId));
		},

		async replace(providerId, fields) {
			await db
				.update(serviceProviders)
				.set({ ...columnsOf(fields), revision: NEXT_REVISION })
				.where(eq(serviceProviders.id, providerId));
			await db
				.delete(serviceProviderTrades)
				.where(eq(serviceProviderTrades.providerId, providerId));
			await db
				.delete(serviceProviderContacts)
				.where(eq(serviceProviderContacts.providerId, providerId));
			await insertParts(db, providerId, fields);
		},

		async respell(exceptId, trades) {
			const rows = await db
				.select({
					providerId: serviceProviderTrades.providerId,
					trade: serviceProviderTrades.trade,
				})
				.from(serviceProviderTrades)
				.where(ne(serviceProviderTrades.providerId, exceptId));
			const changed = new Set<string>();
			const outdated = rows.flatMap(({ providerId, trade }) => {
				const spelling = trades.find((other) => sameName(other, trade));
				return spelling === undefined || spelling === trade
					? []
					: [{ providerId, spelling, trade }];
			});
			for (const { providerId, spelling, trade } of outdated) {
				// oxlint-disable-next-line eslint/no-await-in-loop -- one transaction, one statement at a time
				await db
					.update(serviceProviderTrades)
					.set({ trade: spelling })
					.where(
						and(
							eq(serviceProviderTrades.providerId, providerId),
							eq(serviceProviderTrades.trade, trade),
						),
					);
				changed.add(providerId);
			}
			if (changed.size === 0) return;
			await db
				.update(serviceProviders)
				.set({ revision: NEXT_REVISION })
				.where(inArray(serviceProviders.id, [...changed]));
		},

		async setArchived(providerId, at) {
			await db
				.update(serviceProviders)
				.set({ archivedAt: at, revision: NEXT_REVISION })
				.where(eq(serviceProviders.id, providerId));
		},

		async tasksOf(providerId, projectIds) {
			const parent = alias(tasks, 'parent');
			const naming = db
				.select({ taskId: customFieldValues.taskId })
				.from(customFieldValues)
				.where(eq(customFieldValues.providerId, providerId));
			return db
				.select({
					completedAt: tasks.completedAt,
					due: tasks.due,
					id: tasks.id,
					name: tasks.name,
					parentName: parent.name,
					priority: tasks.priority,
					projectId: tasks.projectId,
				})
				.from(tasks)
				.leftJoin(parent, eq(parent.id, tasks.parentId))
				.where(and(inArray(tasks.id, naming), inArray(tasks.projectId, [...projectIds])));
		},

		async tradesInUse(exceptId) {
			const rows = await db
				.select({ trade: serviceProviderTrades.trade })
				.from(serviceProviderTrades)
				.innerJoin(serviceProviders, eq(serviceProviders.id, serviceProviderTrades.providerId))
				.where(exceptId === null ? undefined : ne(serviceProviders.id, exceptId))
				.orderBy(asc(serviceProviders.createdAt), asc(serviceProviders.id));
			return rows.map(({ trade }: Pick<TradeRow, 'trade'>) => trade);
		},

		async transaction(fn) {
			// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
			return db.transaction(async (tx) => fn(createProvidersRepository(tx)));
		},
	};
}

export type { ProviderFields, ProviderRecord, ProviderState, ProvidersRepository };
export { createProvidersRepository, isStillNamed, NEXT_REVISION };
