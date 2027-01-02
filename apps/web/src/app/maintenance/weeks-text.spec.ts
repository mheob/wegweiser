import {
	germanTranslator,
	getTranslator,
	registerMaintenanceTexts,
	type Translator,
	weeksOfYear,
} from '@wegweiser/shared';
import { beforeAll, describe, expect, it } from 'vite-plus/test';

import { summaryText, weeksList, weeksText } from '#/maintenance/weeks-text';

const WEEKS = weeksOfYear(2027);
/**
 * @param numbers - Calendar weeks of 2027.
 * @returns Their Mondays.
 */
const weeks = (...numbers: readonly number[]): string[] =>
	numbers.map((number) => WEEKS[number - 1] ?? '');

describe('the texts of weeks', () => {
	beforeAll(() => {
		registerMaintenanceTexts();
	});

	it.each([
		{ numbers: [9], text: 'KW 9' },
		{ numbers: [2, 3, 4, 5, 6, 7, 8, 9, 12], text: 'KW 2–9, 12' },
		{ numbers: [12, 1, 2], text: 'KW 1–2, 12' },
	])('says "$text"', ({ numbers, text }) => {
		expect(weeksText(weeks(...numbers), germanTranslator, 2027)).toBe(text);
	});

	it('names the years once one of them is another one', () => {
		expect(weeksText(['2026-12-28', '2027-01-04'], germanTranslator, 2027)).toBe(
			'KW 53/2026, KW 1/2027',
		);
	});

	it.each([
		{ confirmed: 12, missing: [9], text: '12 von 13 Wochen, es fehlt KW 9' },
		{ confirmed: 49, missing: [12, 30, 31], text: '49 von 52 Wochen, es fehlen KW 12, 30–31' },
		{ confirmed: 1, missing: [], text: '1 von 1 Woche' },
		{ confirmed: 0, missing: [], text: 'Noch ist keine Woche bestätigt.' },
	])('sums up: "$text"', ({ confirmed, missing, text }) => {
		const summary = { confirmed, missing: weeks(...missing), total: confirmed + missing.length };

		expect(summaryText(summary, germanTranslator)).toBe(text);
	});
});

describe('the English texts of weeks', () => {
	let t: Translator;

	beforeAll(async () => {
		t = await getTranslator('en');
	});

	it.each([
		{ text: 'Week 9', weeks: weeks(9), year: 2027 },
		{ text: 'Weeks 2–3', weeks: weeks(2, 3), year: 2027 },
		{ text: 'Week 9/2027', weeks: weeks(9), year: 2026 },
		{ text: 'Weeks 45–52/2027', weeks: weeks(45, 46, 47, 48, 49, 50, 51, 52), year: 2028 },
		{ text: 'Week 53/2026, Weeks 1–2/2027', weeks: ['2026-12-28', ...weeks(1, 2)], year: 2027 },
	])('says "$text"', ({ text, weeks: named, year }) => {
		expect(weeksText(named, t, year)).toBe(text);
	});

	it('leaves the noun to the text around a list', () => {
		expect(weeksList(['2026-12-28', ...weeks(1)], t)).toBe('53/2026, 1/2027');
	});

	it.each([
		{ missing: [9], text: '10 of 11 weeks, week 9 missing' },
		{ missing: [9, 12], text: '10 of 12 weeks, weeks 9, 12 missing' },
	])('sums up: "$text"', ({ missing, text }) => {
		const summary = { confirmed: 10, missing: weeks(...missing), total: 10 + missing.length };

		expect(summaryText(summary, t)).toBe(text);
	});
});
