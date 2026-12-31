import type { Locale } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { exampleOf, inputText, readDate, readTyped } from '#/tasks/field-input';

/**
 * @param value - What the field holds.
 * @param badInput - Whether the browser says that the date is incomplete.
 * @returns A date field.
 */
function dateField(value: string, badInput = false): HTMLInputElement {
	const control = document.createElement('input');
	control.value = value;
	Object.defineProperty(control, 'validity', { value: { badInput } });
	return control;
}

describe(readTyped, () => {
	it.each<{ locale: Locale; text: string; value: number | undefined }>([
		{ locale: 'de', text: '1.234,56', value: 123_456 },
		{ locale: 'de', text: '1234,5', value: 123_450 },
		{ locale: 'de', text: '1.234', value: 123_400 },
		{ locale: 'de', text: '12.5', value: undefined },
		{ locale: 'de', text: '12,50 €', value: 1250 },
		{ locale: 'de', text: '-12,50', value: -1250 },
		{ locale: 'de', text: 'zwölf', value: undefined },
		{ locale: 'en', text: '1.234,56', value: undefined },
		{ locale: 'en', text: '12.5', value: 1250 },
	])('reads the amount $text in $locale', ({ locale, text, value }) => {
		expect(readTyped('amount', text, locale)).toStrictEqual({ text, value });
	});

	it.each<{ locale: Locale; text: string; value: string | undefined }>([
		{ locale: 'de', text: '1.234,56', value: '1234.56' },
		{ locale: 'de', text: '12.5', value: undefined },
		{ locale: 'en', text: '12.5', value: '12.5' },
		{ locale: 'de', text: '12 €', value: undefined },
	])('reads the number $text in $locale', ({ locale, text, value }) => {
		expect(readTyped('number', text, locale)).toStrictEqual({ text, value });
	});

	it.each(['text', 'number', 'amount'] as const)('reads a blank %s as none', (type) => {
		expect(readTyped(type, '  ', 'de').value).toBeNull();
	});

	it('takes the blanks around a text away', () => {
		expect(readTyped('text', ' AZ 12 ', 'de')).toStrictEqual({ text: ' AZ 12 ', value: 'AZ 12' });
	});
});

describe(readDate, () => {
	it('keeps the text of the control as it is while the date is incomplete', () => {
		// Any other text would be written into the control and take the typed parts away.
		expect(readDate(dateField('', true), '2027-01-08')).toStrictEqual({
			text: '2027-01-08',
			value: undefined,
		});
		expect(readDate(dateField('0002-01-08'), '')).toStrictEqual({
			text: '0002-01-08',
			value: undefined,
		});
	});

	it('reads a date and an emptied field', () => {
		expect(readDate(dateField('2027-02-01'), '').value).toBe('2027-02-01');
		// With the old date as its text, a refused one would stand in the control again.
		expect(readDate(dateField(''), '2027-01-08')).toStrictEqual({ text: '', value: null });
	});
});

describe(inputText, () => {
	it('writes numbers and amounts as the language does, without the sign of the label', () => {
		expect(inputText('number', '1234.5', 'de')).toBe('1.234,5');
		expect(inputText('number', '1234.5', 'en')).toBe('1,234.5');
		expect(inputText('amount', 123_450, 'de')).toBe('1.234,50');
		expect(inputText('amount', -123_450, 'en')).toBe('-1,234.50');
		expect(inputText('text', null, 'de')).toBe('');
	});

	it.each<Locale>(['de', 'en'])('writes in %s what it reads as the same value', (locale) => {
		for (const cents of [0, 5, -1250, 123_456, 99_999_999_999]) {
			expect(readTyped('amount', inputText('amount', cents, locale), locale).value).toBe(cents);
		}
		for (const number of ['0', '-0.000001', '1234567.25']) {
			expect(readTyped('number', inputText('number', number, locale), locale).value).toBe(number);
		}
	});
});

describe(exampleOf, () => {
	it('shows both separators of the language', () => {
		expect(exampleOf('amount', 'de')).toBe('1.234,56');
		expect(exampleOf('number', 'en')).toBe('1,234.5');
	});
});
