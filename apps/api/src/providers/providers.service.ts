import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { type Provider, sameName } from '@wegweiser/shared';

import { ApiCodeException } from '#/common/api-error';
import { BY_NAME } from '#/common/by-name';
import { CLOCK, type Clock } from '#/common/clock';
import { DB, type Db } from '#/db/client';
import {
	type ProviderFields,
	type ProviderRecord,
	type ProviderState,
	type ProvidersRepository,
	createProvidersRepository,
} from '#/db/providers-repository';

/**
 * @param record - A provider, as stored.
 * @returns It as the api answers it.
 */
function toProvider(record: ProviderRecord): Provider {
	return {
		...record,
		archivedAt: record.archivedAt?.toISOString() ?? null,
		contacts: [...record.contacts],
		trades: [...record.trades],
	};
}

/**
 * Nothing locks across providers: two people who save the same new trade at the same moment in
 * different spellings can both store theirs. The next save of one of the two aligns it.
 *
 * @param fields - A provider as a person saves it.
 * @param inUse - The trades of all other providers.
 * @returns It with each trade in the spelling already in use, if there is one.
 */
function withSpellingInUse(fields: ProviderFields, inUse: readonly string[]): ProviderFields {
	const trades = fields.trades.map(
		(trade) => inUse.find((other) => sameName(other, trade)) ?? trade,
	);
	return { ...fields, trades };
}

/**
 * @param trades - The trades a provider is saved with.
 * @param before - The trades it had.
 * @returns Those it had already and now spells differently: a person corrected them.
 */
function respelled(trades: readonly string[], before: readonly string[]): string[] {
	return trades.filter(
		(trade) => !before.includes(trade) && before.some((old) => sameName(old, trade)),
	);
}

/**
 * The service providers. The routes check `providers.manage`. A change of an existing provider locks
 * it first, so that two changes at once cannot both act on the same earlier state.
 */
@Injectable()
export class ProvidersService {
	private readonly providers: ProvidersRepository;

	public constructor(
		@Inject(DB) db: Db,
		@Inject(CLOCK) private readonly clock: Clock,
	) {
		this.providers = createProvidersRepository(db);
	}

	/** @returns Every provider, archived ones too, by company in German order. */
	public async list(): Promise<Provider[]> {
		const records = await this.providers.list();
		return records
			.toSorted((a, b) => BY_NAME.compare(a.company, b.company))
			.map((record) => toProvider(record));
	}

	/**
	 * @param providerId - The provider.
	 * @returns The provider.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	public async detail(providerId: string): Promise<Provider> {
		const record = await this.providers.findById(providerId);
		if (record === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
		return toProvider(record);
	}

	/**
	 * @param createdBy - Who creates it.
	 * @param fields - The provider. A trade takes the spelling another provider uses.
	 * @returns The new provider's id.
	 */
	public async create(createdBy: string, fields: ProviderFields): Promise<string> {
		return this.providers.transaction(async (repository) =>
			repository.create({
				createdAt: this.clock.now(),
				createdBy,
				fields: withSpellingInUse(fields, await repository.tradesInUse(null)),
			}),
		);
	}

	/**
	 * Replaces a provider as a whole.
	 *
	 * @param providerId - The provider.
	 * @param fields - Its new state. A new trade takes the spelling another provider uses. One the
	 *   provider had and now spells differently is corrected for every provider that has it.
	 * @param revision - The revision the change is based on.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `provider_changed` for an older revision.
	 */
	public async update(providerId: string, fields: ProviderFields, revision: number): Promise<void> {
		await this.change(providerId, async (repository, state) => {
			if (state.revision !== revision) {
				throw new ApiCodeException(HttpStatus.CONFLICT, 'provider_changed');
			}
			const current = await repository.findById(providerId);
			const corrected = respelled(fields.trades, current?.trades ?? []);
			const inUse = await repository.tradesInUse(providerId);
			await repository.respell(providerId, corrected);
			await repository.replace(
				providerId,
				withSpellingInUse(
					fields,
					inUse.filter((other) => !corrected.some((trade) => sameName(trade, other))),
				),
			);
		});
	}

	/**
	 * An archived provider keeps its first date.
	 *
	 * @param providerId - The provider.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	public async archive(providerId: string): Promise<void> {
		await this.change(providerId, async (repository, state) => {
			if (state.archivedAt !== null) return;
			await repository.setArchived(providerId, this.clock.now());
		});
	}

	/**
	 * Brings an archived provider back. One in use stays as it is.
	 *
	 * @param providerId - The provider.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	public async restore(providerId: string): Promise<void> {
		await this.change(providerId, async (repository, state) => {
			if (state.archivedAt === null) return;
			await repository.setArchived(providerId, null);
		});
	}

	/**
	 * Deletes a provider with its trades and contacts.
	 *
	 * @param providerId - The provider.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	public async remove(providerId: string): Promise<void> {
		const removed = await this.providers.remove(providerId);
		if (!removed) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
	}

	/**
	 * Runs a change of one provider in a transaction that locks it.
	 *
	 * @param providerId - The provider.
	 * @param fn - The change, with the provider's state under the lock.
	 * @throws {ApiCodeException} 404 `not_found`.
	 */
	private async change(
		providerId: string,
		fn: (repository: ProvidersRepository, state: ProviderState) => Promise<void>,
	): Promise<void> {
		await this.providers.transaction(async (repository) => {
			const state = await repository.lock(providerId);
			if (state === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
			await fn(repository, state);
		});
	}
}
