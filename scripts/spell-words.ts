// Word-list helpers for `sync-spell-words.ts`. Both spell checkers match words case-insensitively.

/**
 * Merges word lists into one sorted list without duplicates. The first spelling of a word wins.
 *
 * @param lists - The word lists to merge.
 * @returns The merged, sorted words.
 */
export function mergeWords(...lists: readonly (readonly string[])[]): string[] {
	const words = new Map<string, string>();

	for (const word of lists.flat()) {
		if (!words.has(word.toLowerCase())) {
			words.set(word.toLowerCase(), word);
		}
	}

	// `sort` on a fresh copy: with no root tsconfig.json yet, type checking uses the default `lib`,
	// which lacks `toSorted`.
	// oxlint-disable-next-line unicorn/no-array-sort
	return [...words.values()].sort((first, second) => first.localeCompare(second, 'en'));
}

/**
 * Lists the words of `merged` that `known` lacks.
 *
 * @param known - The words a list already has.
 * @param merged - The words it should have.
 * @returns The missing words, in the order of `merged`.
 */
export function findMissingWords(known: readonly string[], merged: readonly string[]): string[] {
	const knownWords = new Set(known.map((word) => word.toLowerCase()));
	return merged.filter((word) => !knownWords.has(word.toLowerCase()));
}
