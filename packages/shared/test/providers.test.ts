import { describe, expect, it } from 'vite-plus/test';

import {
	API_ERROR_CODES,
	API_PATHS,
	MAX_COMPANY,
	MAX_CONTACTS,
	MAX_TRADE,
	MAX_TRADES,
	PROVIDER_CONTACT_YEARS,
	providerDetailsUntil,
	providerInputSchema,
	providerListResponseSchema,
	providerSchema,
	providerTasksResponseSchema,
	sameName,
	updateProviderSchema,
} from '#/index';

const contact = {
	email: 'max@example.org',
	name: 'Max Muster',
	phone: '+49 800 5550101',
	role: 'Bauleitung',
};

const input = {
	address: 'Musterstraße 1\n12345 Musterstadt',
	company: 'Müller & Söhne Beispielbau',
	contacts: [contact],
	email: 'info@example.org',
	note: 'Erreichbar ab 8 Uhr.\nBitte vorher anrufen.',
	phone: '+49 800 5550100',
	trades: ['Dachdecker', 'Klempner'],
};

const OPTIONAL_FIELDS = ['phone', 'email', 'address', 'note'] as const;
const OPTIONAL_CONTACT_FIELDS = ['role', 'phone', 'email'] as const;

/**
 * @param length - The length of the whole address.
 * @returns An e-mail address whose domain labels stay within 63 characters.
 */
const emailOfLength = (length: number): string => {
	const domain = `@${'d'.repeat(60)}.${'d'.repeat(60)}.${'d'.repeat(60)}.example.org`;

	return `${'a'.repeat(length - domain.length)}${domain}`;
};

const accepts = (changes: Readonly<object>): boolean =>
	providerInputSchema.safeParse({ ...input, ...changes }).success;
const acceptsContact = (changes: Readonly<object>): boolean =>
	accepts({ contacts: [{ ...contact, ...changes }] });

describe('provider input schema', () => {
	it('takes a complete provider as typed, line breaks of address and note included', () => {
		expect(providerInputSchema.parse(input)).toStrictEqual(input);
	});

	it('takes a company alone', () => {
		const bare = {
			address: null,
			company: 'Beispiel GmbH',
			contacts: [],
			email: null,
			note: null,
			phone: null,
			trades: [],
		};

		expect(providerInputSchema.parse(bare)).toStrictEqual(bare);
	});

	it('trims every text', () => {
		expect(
			providerInputSchema.parse({
				address: ' Musterstraße 1\n12345 Musterstadt\n',
				company: ' Beispiel GmbH ',
				contacts: [
					{
						email: ' max@example.org ',
						name: ' Max Muster ',
						phone: ' +49 800 5550101 ',
						role: ' Büro ',
					},
				],
				email: ' info@example.org ',
				note: ' Notiz ',
				phone: ' +49 800 5550100 ',
				trades: [' Dachdecker '],
			}),
		).toStrictEqual({
			address: 'Musterstraße 1\n12345 Musterstadt',
			company: 'Beispiel GmbH',
			contacts: [
				{ email: 'max@example.org', name: 'Max Muster', phone: '+49 800 5550101', role: 'Büro' },
			],
			email: 'info@example.org',
			note: 'Notiz',
			phone: '+49 800 5550100',
			trades: ['Dachdecker'],
		});
	});

	it.each(OPTIONAL_FIELDS)('turns an empty %s into null', (field) => {
		expect(providerInputSchema.parse({ ...input, [field]: '' })[field]).toBeNull();
		expect(providerInputSchema.parse({ ...input, [field]: '  ' })[field]).toBeNull();
	});

	it.each(OPTIONAL_CONTACT_FIELDS)('turns an empty %s of a contact into null', (field) => {
		const contacts = [{ ...contact, [field]: '  ' }];

		expect(providerInputSchema.parse({ ...input, contacts }).contacts).toStrictEqual([
			{ ...contact, [field]: null },
		]);
	});

	it.each(['', '   ', 'Beispiel\nGmbH', 'Beispiel\rGmbH', 'a\u0000b'])(
		'refuses the company %j',
		(company) => {
			expect(accepts({ company })).toBe(false);
		},
	);

	it.each(['', '   ', 'Dach\nDecker', 'a\u0000b'])('refuses the trade %j', (trade) => {
		expect(accepts({ trades: [trade] })).toBe(false);
	});

	it.each(['', '   ', 'Max\nMuster', 'a\u0000b'])('refuses the contact name %j', (name) => {
		expect(acceptsContact({ name })).toBe(false);
	});

	it.each(OPTIONAL_FIELDS)('refuses a null character in %s', (field) => {
		expect(accepts({ [field]: 'a\u0000b' })).toBe(false);
	});

	it.each(OPTIONAL_CONTACT_FIELDS)('refuses a null character in %s of a contact', (field) => {
		expect(acceptsContact({ [field]: 'a\u0000b' })).toBe(false);
	});

	it('writes every phone number in the international notation', () => {
		const contacts = [{ ...contact, phone: '02631 / 123-45' }];
		const parsed = providerInputSchema.parse({ ...input, contacts, phone: '0800 555 0100' });

		expect(parsed.phone).toBe('+49 800 5550100');
		expect(parsed.contacts[0]?.phone).toBe('+49 2631 12345');
	});

	it.each(['auf Anfrage', '110', '0800 555 0100 (24h)', `+49 800 5550100${' '.repeat(40)}x`])(
		'refuses the phone number %j',
		(phone) => {
			expect(accepts({ phone })).toBe(false);
			expect(acceptsContact({ phone })).toBe(false);
		},
	);

	it('refuses a line break in a phone number and a function', () => {
		expect(accepts({ phone: '0800\n555' })).toBe(false);
		expect(acceptsContact({ phone: '0800\n555' })).toBe(false);
		expect(acceptsContact({ role: 'Bau\nLeitung' })).toBe(false);
	});

	it.each([
		'info@müller-wärme.example',
		// The umlaut as two characters, as macOS writes it.
		'info@müller.example'.normalize('NFD'),
		'info@xn--mller-kva.example',
		'info@beispiel.köln',
	])('takes an umlaut in the domain of the e-mail %j', (email) => {
		expect(accepts({ email })).toBe(true);
		expect(acceptsContact({ email })).toBe(true);
	});

	it.each(['max@', 'max', '@example.org', 'max@example org', 'müller@example.org', 'max@-ä.de'])(
		'refuses the e-mail %j',
		(email) => {
			expect(accepts({ email })).toBe(false);
			expect(acceptsContact({ email })).toBe(false);
		},
	);

	it.each([
		['the same', ['Dachdecker', 'Dachdecker']],
		['another case', ['Dachdecker', 'DACHDECKER']],
		['another case of an umlaut', ['Türen', 'TÜREN']],
		['spaces around it', ['Dachdecker', ' DACHDECKER ']],
	])('refuses a trade twice: %s', (_name, trades) => {
		expect(accepts({ trades })).toBe(false);
	});

	it('refuses a missing or an unknown field', () => {
		const { note: _note, ...withoutNote } = input;

		expect(providerInputSchema.safeParse(withoutNote).success).toBe(false);
		expect(accepts({ archivedAt: null })).toBe(false);
		expect(acceptsContact({ id: 'x' })).toBe(false);
	});
});

describe('the limits of a provider', () => {
	it.each([
		['company', MAX_COMPANY, 200],
		['address', 500, 500],
		['note', 2000, 2000],
	])('takes %s up to its limit', (field, limit, expected) => {
		expect(limit).toBe(expected);
		expect(accepts({ [field]: 'a'.repeat(limit) })).toBe(true);
		expect(accepts({ [field]: 'a'.repeat(limit + 1) })).toBe(false);
	});

	it.each([
		['name', 100],
		['role', 100],
	])('takes %s of a contact up to its limit', (field, limit) => {
		expect(acceptsContact({ [field]: 'a'.repeat(limit) })).toBe(true);
		expect(acceptsContact({ [field]: 'a'.repeat(limit + 1) })).toBe(false);
	});

	it('takes an e-mail address up to 254 characters', () => {
		expect(emailOfLength(254)).toHaveLength(254);
		expect(accepts({ email: emailOfLength(254) })).toBe(true);
		expect(accepts({ email: emailOfLength(255) })).toBe(false);
		expect(acceptsContact({ email: emailOfLength(254) })).toBe(true);
		expect(acceptsContact({ email: emailOfLength(255) })).toBe(false);
	});

	it('takes up to 20 trades of up to 60 characters', () => {
		const trades = Array.from({ length: MAX_TRADES }, (_, index) => `Gewerk ${index}`);

		expect([MAX_TRADES, MAX_TRADE]).toStrictEqual([20, 60]);
		expect(accepts({ trades })).toBe(true);
		expect(accepts({ trades: [...trades, 'Noch eins'] })).toBe(false);
		expect(accepts({ trades: ['a'.repeat(MAX_TRADE)] })).toBe(true);
		expect(accepts({ trades: ['a'.repeat(MAX_TRADE + 1)] })).toBe(false);
	});

	it('takes up to 30 contacts, also with the same name', () => {
		const contacts = Array.from({ length: MAX_CONTACTS }, () => contact);

		expect(MAX_CONTACTS).toBe(30);
		expect(accepts({ contacts })).toBe(true);
		expect(accepts({ contacts: [...contacts, contact] })).toBe(false);
	});

	it('counts after trimming', () => {
		expect(accepts({ company: ` ${'a'.repeat(MAX_COMPANY)} ` })).toBe(true);
	});
});

describe('update provider schema', () => {
	it('takes the provider with the revision it is based on', () => {
		expect(updateProviderSchema.parse({ ...input, revision: 1 })).toStrictEqual({
			...input,
			revision: 1,
		});
	});

	// The last one does not fit the integer column.
	it.each([undefined, null, 0, -1, 1.5, '1', 2_147_483_648])(
		'refuses the revision %j',
		(revision) => {
			expect(updateProviderSchema.safeParse({ ...input, revision }).success).toBe(false);
		},
	);

	it('keeps the rules of the input', () => {
		expect(
			updateProviderSchema.safeParse({ ...input, revision: 1, trades: ['Dach', 'DACH'] }).success,
		).toBe(false);
	});
});

describe('provider responses', () => {
	const provider = {
		...input,
		archivedAt: null,
		id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
		revision: 3,
	};

	it('answers active and archived providers', () => {
		const archived = { ...provider, archivedAt: '2027-01-08T09:00:00.000Z' };
		const body = {
			providers: [
				{ ...provider, openTasks: 2 },
				{ ...archived, openTasks: 0 },
			],
		};

		expect(providerListResponseSchema.parse(body)).toStrictEqual(body);
		expect(providerSchema.safeParse({ ...provider, archivedAt: 'gestern' }).success).toBe(false);
	});

	it('counts the open tasks only in the list', () => {
		expect(providerListResponseSchema.safeParse({ providers: [provider] }).success).toBe(false);
		expect(providerSchema.parse({ ...provider, openTasks: 2 })).toStrictEqual(provider);
	});

	it('reads what is stored, whatever the write limits are', () => {
		const stored = { ...provider, company: 'a'.repeat(MAX_COMPANY + 1), email: 'max@' };

		expect(providerSchema.parse(stored)).toStrictEqual(stored);
	});

	it('answers the tasks that lie with a provider', () => {
		const task = {
			completedAt: null,
			due: '2027-01-08',
			id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11',
			name: 'Dachrinne reinigen',
			parentName: null,
			projectArchived: false,
			projectId: '7d3c2b1a-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
			projectName: 'Instandhaltung',
		};
		const done = {
			...task,
			completedAt: '2027-01-08T09:00:00.000Z',
			due: null,
			parentName: 'Dach',
			projectArchived: true,
		};
		const body = { tasks: [task, done] };

		expect(providerTasksResponseSchema.parse(body)).toStrictEqual(body);
	});
});

describe(sameName, () => {
	it.each([
		['Example Electrics ', 'example electrics'],
		['MÜLLER', 'Müller'],
		// The umlaut as one character and as a letter with a combining mark, as macOS writes it.
		['B\u00FCro', 'Bu\u0308ro'],
	])('takes %j and %j as the same', (first, second) => {
		expect(sameName(first, second)).toBe(true);
	});

	it('tells different names apart', () => {
		expect(sameName('Example Electrics', 'Example Electric')).toBe(false);
	});
});

describe('the api of providers', () => {
	it('has its path and error code', () => {
		expect(API_PATHS.providers).toBe('/api/providers');
		expect(API_ERROR_CODES).toContain('provider_changed');
	});
});

describe(providerDetailsUntil, () => {
	it.each([
		['2027-03-01T09:30:00.000Z', '2030-03-01T09:30:00.000Z'],
		// 2031 has no 29 February: the last day of the month.
		['2028-02-29T09:30:00.000Z', '2031-02-28T09:30:00.000Z'],
		// 2032 has one, and it does not move the date.
		['2029-02-28T09:30:00.000Z', '2032-02-28T09:30:00.000Z'],
	])('keeps the details of a provider archived at %s until %s', (archivedAt, until) => {
		expect(providerDetailsUntil(new Date(archivedAt)).toISOString()).toBe(until);
	});

	it('keeps them for three years', () => {
		expect(PROVIDER_CONTACT_YEARS).toBe(3);
	});

	it('leaves its argument alone', () => {
		const archivedAt = new Date('2027-03-01T09:30:00.000Z');
		providerDetailsUntil(archivedAt);

		expect(archivedAt.toISOString()).toBe('2027-03-01T09:30:00.000Z');
	});
});
