import { describe, expect, it } from 'vite-plus/test';

import { type ProviderFilter, searchProviders, tradesInUse } from '#/providers/provider-search';
import { EXAMPLE_PROVIDERS } from '#/providers/testing/example-providers';

const ALL: ProviderFilter = { archived: true, text: '', trade: '' };

const found = (filter: Partial<ProviderFilter>): string[] =>
	searchProviders(EXAMPLE_PROVIDERS, { ...ALL, ...filter }, 'de-DE').map(({ company }) => company);

const GARDEN = 'Grünwerk Gartenbau';
const HEATING = 'Müller Wärme GmbH';
const ROOF = 'Beispiel Dachbau';
const CLEANING = 'Straßenglanz Reinigung';

describe(searchProviders, () => {
	it('keeps every provider in the given order without a filter', () => {
		expect(found({})).toStrictEqual([ROOF, GARDEN, HEATING, CLEANING]);
	});

	it.each([
		{ name: 'the company', text: 'GARTEN', want: [GARDEN] },
		{ name: 'a trade', text: 'HEIZUNG', want: [HEATING] },
		{ name: 'the name of a contact', text: 'ÖZLEM', want: [HEATING] },
		{ name: 'another case, umlauts included', text: 'MÜLLER', want: [HEATING] },
		{ name: 'an umlaut of two characters', text: 'Müller'.normalize('NFD'), want: [HEATING] },
		{ name: 'ß written as SS', text: 'STRASSENGLANZ', want: [CLEANING] },
		{ name: 'spaces around the text', text: '  Garten  ', want: [GARDEN] },
		{ name: 'every word, in any field', text: 'Özlem Müller', want: [HEATING] },
		{ name: 'nothing when one word is missing', text: 'Müller Garten', want: [] },
		{ name: 'nothing of a phone number', text: '0800', want: [] },
	])('finds $name', ({ text, want }) => {
		expect(found({ text })).toStrictEqual(want);
	});

	it('leaves archived providers out unless asked for', () => {
		expect(found({ archived: false })).toStrictEqual([ROOF, GARDEN, HEATING]);
	});

	it('filters by trade, whatever its case', () => {
		expect(found({ trade: 'Winterdienst' })).toStrictEqual([GARDEN, CLEANING]);
		expect(found({ trade: 'winterdienst' })).toStrictEqual([GARDEN, CLEANING]);
	});

	it('combines text, trade and archive', () => {
		expect(found({ archived: false, trade: 'Winterdienst' })).toStrictEqual([GARDEN]);
		expect(found({ text: 'Straßenglanz', trade: 'Winterdienst' })).toStrictEqual([CLEANING]);
		expect(found({ archived: false, text: 'Straßenglanz', trade: 'Winterdienst' })).toStrictEqual(
			[],
		);
	});
});

describe(tradesInUse, () => {
	it('lists each trade once, sorted as the language sorts', () => {
		expect(tradesInUse(EXAMPLE_PROVIDERS, 'de-DE')).toStrictEqual([
			'Dach',
			'Gartenpflege',
			'Heizung',
			'Ölfeuerung',
			'Reinigung',
			'Winterdienst',
		]);
	});
});
