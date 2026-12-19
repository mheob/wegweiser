import { describe, expect, it } from 'vite-plus/test';

import { firstName, initials } from '#/ui/person-name';

describe(firstName, () => {
	it('takes the first word as the first name', () => {
		expect(firstName('Erika Beispiel')).toBe('Erika');
		expect(firstName('  Cher ')).toBe('Cher');
		expect(firstName('   ')).toBe('');
	});

	it('keeps an astral first letter whole', () => {
		expect(firstName('𝒜da Beispiel')).toBe('𝒜da');
	});
});

describe(initials, () => {
	it('takes the first letters of the first and the last word', () => {
		expect(initials('Erika Beispiel')).toBe('EB');
		expect(initials('Max von Muster')).toBe('MM');
		expect(initials('hildegard übel')).toBe('HÜ');
	});

	it('takes one letter of a one-word name', () => {
		expect(initials('Cher')).toBe('C');
	});

	it('counts a hyphenated name as one word', () => {
		expect(initials('Friederike-Wilhelmine von Beispielfeld-Musterfeld')).toBe('FB');
	});

	it('keeps an astral first letter whole', () => {
		expect(initials('𝒜da Beispiel')).toBe('𝒜B');
	});

	it('gives nothing for a blank name', () => {
		expect(initials(' ')).toBe('');
	});
});
