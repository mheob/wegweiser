import { describe, expect, it } from 'vite-plus/test';

import {
	compareDecimals,
	decimalSchema,
	formatCents,
	formatDecimal,
	isTooLarge,
	type Locale,
	LOCALES,
	MAX_CENTS,
	MAX_DECIMALS,
	parseCents,
	parseDecimal,
} from '#/index';

const NO_BREAK = '\u00A0';
const NARROW = '\u202F';
const MINUS = '\u2212';

describe(parseDecimal, () => {
	it.each([
		['0', '0'],
		['12', '12'],
		['1234', '1234'],
		['1234,5', '1234.5'],
		['1.234', '1234'],
		['1.234,56', '1234.56'],
		['12.345.678,9', '12345678.9'],
		['0,1', '0.1'],
		['-12,5', '-12.5'],
		['-1.234', '-1234'],
	])('reads the German %j as %s', (text, value) => {
		expect(parseDecimal(text, 'de', MAX_DECIMALS)).toBe(value);
	});

	it.each([
		['12.5', '12.5'],
		['1.234', '1.234'],
		['1,234', '1234'],
		['1,234.56', '1234.56'],
		['-12,345,678.9', '-12345678.9'],
	])('reads the English %j as %s', (text, value) => {
		expect(parseDecimal(text, 'en', MAX_DECIMALS)).toBe(value);
	});

	it.each<[string, Locale]>([
		// A decimal separator of the other language, or a group that is not one of three.
		['12.5', 'de'],
		['1234.56', 'de'],
		['1,234.56', 'de'],
		['12,5', 'en'],
		['1.234,56', 'en'],
		['1.23', 'de'],
		['1.2345', 'de'],
		['1234.567', 'de'],
		['1.234567', 'de'],
		['1..234', 'de'],
		['.234', 'de'],
		// Most likely 0,123 and not 123.
		['0.123', 'de'],
		['0,123', 'en'],
		['01.234', 'de'],
		['1,2,3', 'de'],
		['1,234.567', 'de'],
	])('refuses %j in %s: the separators do not fit', (text, locale) => {
		expect(parseDecimal(text, locale, MAX_DECIMALS)).toBeNull();
	});

	it.each([
		'',
		' ',
		'-',
		',',
		'5,',
		',5',
		'--5',
		'- 5',
		'5-',
		'+5',
		'1e3',
		'0x10',
		'zwölf',
		'12 m²',
		'5 €',
		'5 6',
		'1\n234',
		'Infinity',
		'NaN',
		'١٢',
	])('refuses %j, which is not clearly one number', (text) => {
		expect(parseDecimal(text, 'de', MAX_DECIMALS)).toBeNull();
	});

	it.each([' ', NO_BREAK, NARROW])('takes the space %j around and between groups', (space) => {
		expect(parseDecimal(`${space}12,5${space}`, 'de', MAX_DECIMALS)).toBe('12.5');
		expect(parseDecimal(`1${space}234${space}567,5`, 'de', MAX_DECIMALS)).toBe('1234567.5');
		expect(parseDecimal(`12${space}34`, 'de', MAX_DECIMALS)).toBeNull();
	});

	it('refuses two kinds of grouping in one number', () => {
		expect(parseDecimal('1.234 567', 'de', MAX_DECIMALS)).toBeNull();
	});

	it('takes the typographic minus', () => {
		expect(parseDecimal(`${MINUS}12,5`, 'de', MAX_DECIMALS)).toBe('-12.5');
	});

	it.each([
		['007', '7'],
		['00', '0'],
		['1,50', '1.5'],
		['1,000', '1'],
		['-0', '0'],
		['-0,00', '0'],
		['-0,50', '-0.5'],
	])('writes %j in its one form, %s', (text, value) => {
		expect(parseDecimal(text, 'de', MAX_DECIMALS)).toBe(value);
	});

	it('keeps every digit', () => {
		expect(parseDecimal('-999.999.999.999,999999', 'de', MAX_DECIMALS)).toBe(
			'-999999999999.999999',
		);
	});

	it('refuses more digits than a value can hold, typed zeros included', () => {
		expect(parseDecimal('1000000000000', 'de', MAX_DECIMALS)).toBeNull();
		expect(parseDecimal('0,1234567', 'de', MAX_DECIMALS)).toBeNull();
		expect(parseDecimal('1,500', 'de', 2)).toBeNull();
		expect(parseDecimal('1,50', 'de', 2)).toBe('1.5');
	});
});

describe(formatDecimal, () => {
	it.each<[string, string, string]>([
		['0', '0', '0'],
		['-12.5', '-12,5', '-12.5'],
		['123', '123', '123'],
		['-123456', '-123.456', '-123,456'],
		['1234.5678', '1.234,5678', '1,234.5678'],
		['999999999999.999999', '999.999.999.999,999999', '999,999,999,999.999999'],
	])('writes %s as %j in German and %j in English', (value, german, english) => {
		expect(formatDecimal(value, 'de')).toBe(german);
		expect(formatDecimal(value, 'en')).toBe(english);
	});

	it.each(LOCALES)('is read back unchanged in %s', (locale) => {
		for (const value of [
			'0',
			'0.1',
			'-0.000001',
			'1.234',
			'999',
			'1000',
			'-1234',
			'100000.5',
			'1234567.125',
			'-999999999999.999999',
		]) {
			expect(decimalSchema.parse(value)).toBe(value);
			expect(parseDecimal(formatDecimal(value, locale), locale, MAX_DECIMALS)).toBe(value);
		}
	});
});

describe(compareDecimals, () => {
	it.each([
		['-10', '-2'],
		['-2', '0'],
		['-0.5', '0.5'],
		['-0.5', '-0.000001'],
		['0.09', '0.1'],
		['2', '10'],
		['9.999999', '10'],
		// The same floating-point number.
		['999999999999.999998', '999999999999.999999'],
		['-999999999999.999999', '-999999999999.999998'],
	])('puts %s before %s', (smaller, larger) => {
		expect(compareDecimals(smaller, larger)).toBeLessThan(0);
		expect(compareDecimals(larger, smaller)).toBeGreaterThan(0);
	});

	it.each(['0', '-0.5', '12.05', '999999999999.999999'])('finds %s equal to itself', (value) => {
		expect(compareDecimals(value, value)).toBe(0);
	});
});

describe(parseCents, () => {
	it.each([
		['1.234,56 €', 123_456],
		[`1.234,56${NO_BREAK}€`, 123_456],
		[`1.234,56${NARROW}€`, 123_456],
		['1.234,56€', 123_456],
		['€ 1.234,56', 123_456],
		['€5', 500],
		['-5 €', -500],
		['-€5', -500],
		['€ -5', -500],
		[`${MINUS}5,05 €`, -505],
		['1.234', 123_400],
		['0,1', 10],
		['0,07', 7],
		['-0,50', -50],
		// The floating-point product 1.15 * 100 is 114.99999999999999.
		['1,15', 115],
	])('reads the German %j as %i cents', (text, cents) => {
		expect(parseCents(text, 'de')).toBe(cents);
	});

	it('reads the English way of writing an amount', () => {
		expect(parseCents('€1,234.56', 'en')).toBe(123_456);
		expect(parseCents('1.5', 'en')).toBe(150);
	});

	it.each([
		'',
		'€',
		'-€',
		'€5€',
		'5 €€',
		'-€-5',
		'5€6',
		'5 $',
		'12.5',
		'1,234',
		'1,500',
		'1.234,567',
	])('refuses %j', (text) => {
		expect(parseCents(text, 'de')).toBeNull();
	});

	it('refuses three decimals in English too', () => {
		expect(parseCents('1.234', 'en')).toBeNull();
	});

	it.each(['0', '-0', '-0,00 €'])('reads %j as zero without a sign', (text) => {
		expect(parseCents(text, 'de')).toBe(0);
	});

	it('takes amounts up to the limit, of both signs', () => {
		expect(parseCents('999.999.999,99', 'de')).toBe(MAX_CENTS);
		expect(parseCents('-999.999.999,99', 'de')).toBe(-MAX_CENTS);
		expect(parseCents('1.000.000.000', 'de')).toBeNull();
		expect(parseCents('-1.000.000.000', 'de')).toBeNull();
	});
});

describe(isTooLarge, () => {
	it.each<{ large: boolean; text: string; type: 'amount' | 'number' }>([
		{ large: true, text: '1234567890123', type: 'number' },
		{ large: true, text: '-1.234.567.890.123,5', type: 'number' },
		{ large: false, text: '999.999.999.999,999999', type: 'number' },
		{ large: true, text: '1.000.000.000', type: 'amount' },
		{ large: true, text: '-1234567890123 €', type: 'amount' },
		{ large: false, text: '999.999.999,99', type: 'amount' },
		// Not clear, so their size is not known.
		{ large: false, text: '12.5', type: 'number' },
		{ large: false, text: '1.000.000.000,123', type: 'amount' },
		{ large: false, text: 'viel', type: 'amount' },
	])('says $large for the $type $text', ({ large, text, type }) => {
		expect(isTooLarge(type, text, 'de')).toBe(large);
	});
});

describe(formatCents, () => {
	it('writes euros and cents as the language does', () => {
		expect(formatCents(123_456, 'de')).toBe(`1.234,56${NO_BREAK}€`);
		expect(formatCents(-5, 'de')).toBe(`-0,05${NO_BREAK}€`);
		expect(formatCents(123_456, 'en')).toBe('€1,234.56');
		expect(formatCents(-10, 'en')).toBe('-€0.10');
	});

	it.each(LOCALES)('is read back unchanged in %s', (locale) => {
		for (const cents of [0, 1, -1, 10, 99, 115, 100_000, -123_456, MAX_CENTS, -MAX_CENTS]) {
			expect(parseCents(formatCents(cents, locale), locale)).toBe(cents);
		}
	});
});
