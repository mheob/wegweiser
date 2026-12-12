import { describe, expect, it } from 'vite-plus/test';

import { findMissingWords, mergeWords } from './spell-words.ts';

describe(mergeWords, () => {
	it('keeps the first spelling of a word', () => {
		expect(mergeWords(['Beirat'], ['beirat'])).toStrictEqual(['Beirat']);
	});

	it('sorts and removes duplicates across lists', () => {
		expect(mergeWords(['b', 'a'], ['a', 'c'])).toStrictEqual(['a', 'b', 'c']);
	});
});

describe(findMissingWords, () => {
	it('finds words missing from a list', () => {
		expect(findMissingWords(['a'], ['a', 'B'])).toStrictEqual(['B']);
	});

	it('matches case-insensitively', () => {
		expect(findMissingWords(['b'], ['B'])).toStrictEqual([]);
	});
});
