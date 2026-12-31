import { providerDetailsUntil } from '@wegweiser/shared';
import { and, asc, inArray, isNotNull, or } from 'drizzle-orm';

import type { Db } from '#/db/client';
import { NEXT_REVISION } from '#/db/providers-repository';
import { serviceProviderContacts, serviceProviders } from '#/db/schema';

const NO_DETAILS = { address: null, email: null, note: null, phone: null };

/**
 * Deletes the contacts, phone, e-mail, address and note of the providers whose period after the
 * archive is over (`providerDetailsUntil`, the date the page shows). Company and trades stay. Each
 * gets a new revision, so that a page still open cannot save the details back.
 *
 * @param db - The database.
 * @param now - The time.
 * @returns How many providers still held a detail.
 */
export async function deleteProviderDetails(db: Db, now: Readonly<Date>): Promise<number> {
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- Drizzle's transaction, a class
	return db.transaction(async (tx) => {
		// Locked before anything is decided: a restore or a save either came first and counts, or waits.
		const archived = await tx
			.select({ archivedAt: serviceProviders.archivedAt, id: serviceProviders.id })
			.from(serviceProviders)
			.where(isNotNull(serviceProviders.archivedAt))
			.orderBy(asc(serviceProviders.id))
			.for('update');
		const due = archived.flatMap(
			({ archivedAt, id }: { readonly archivedAt: Readonly<Date> | null; readonly id: string }) =>
				archivedAt !== null && providerDetailsUntil(archivedAt) < now ? [id] : [],
		);
		if (due.length === 0) return 0;
		const contacts = await tx
			.delete(serviceProviderContacts)
			.where(inArray(serviceProviderContacts.providerId, due))
			.returning({ providerId: serviceProviderContacts.providerId });
		const hadContacts = contacts.map(
			({ providerId }: Readonly<{ providerId: string }>) => providerId,
		);
		const holdsDetails = or(
			inArray(serviceProviders.id, hadContacts),
			isNotNull(serviceProviders.address),
			isNotNull(serviceProviders.email),
			isNotNull(serviceProviders.note),
			isNotNull(serviceProviders.phone),
		);
		const cleaned = await tx
			.update(serviceProviders)
			.set({ ...NO_DETAILS, revision: NEXT_REVISION })
			.where(and(inArray(serviceProviders.id, due), holdsDetails))
			.returning({ id: serviceProviders.id });
		return cleaned.length;
	});
}
