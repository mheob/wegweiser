import { describe, expect, it } from 'vite-plus/test';

import { normalizeStoredPhones } from '#/db/phone-format';
import { serviceProviderContacts, serviceProviders, users } from '#/db/schema';
import { createTestDb } from '#test/test-db';

describe(normalizeStoredPhones, () => {
	it('rewrites stored numbers once and leaves what has no international form', async () => {
		const db = await createTestDb();
		const [person] = await db
			.insert(users)
			.values({ email: 'erika@example.org', name: 'Erika Beispiel' })
			.returning({ id: users.id });
		const createdBy = person.id;
		const [provider] = await db
			.insert(serviceProviders)
			.values({ company: 'Beispiel GmbH', createdBy, phone: '02631 / 123-45' })
			.returning({ id: serviceProviders.id });
		const providerId = provider.id;
		await db.insert(serviceProviderContacts).values([
			{ name: 'Anton', phone: '+49 (0) 800 / 555-01 01', position: 0, providerId },
			{ name: 'Berta', phone: 'nur per E-Mail', position: 1, providerId },
			{ name: 'Carla', phone: null, position: 2, providerId },
		]);

		await expect(normalizeStoredPhones(db)).resolves.toBe(2);
		await expect(normalizeStoredPhones(db)).resolves.toBe(0);

		const companies = await db.select({ phone: serviceProviders.phone }).from(serviceProviders);
		const contacts = await db
			.select({ phone: serviceProviderContacts.phone })
			.from(serviceProviderContacts)
			.orderBy(serviceProviderContacts.position);

		expect(companies).toStrictEqual([{ phone: '+49 2631 12345' }]);
		expect(contacts.map(({ phone }) => phone)).toStrictEqual([
			'+49 800 5550101',
			'nur per E-Mail',
			null,
		]);
	});
});
