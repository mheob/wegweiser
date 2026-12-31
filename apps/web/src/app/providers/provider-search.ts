/* oxlint-disable typescript/prefer-readonly-parameter-types -- the shared types are mutable */
import { type ListedProvider, type Provider, sameName } from '@wegweiser/shared';

interface ProviderFilter {
	/** Whether archived providers are shown too. */
	readonly archived: boolean;
	/** What the person typed; every word must be found. */
	readonly text: string;
	/** A trade, or an empty string for all. */
	readonly trade: string;
}

/**
 * @param text - A text.
 * @param tag - The BCP 47 tag of the language.
 * @returns The text without differences in case or in the Unicode form of an umlaut. The upper case
 *   last, because it also makes `ß` and `SS` the same.
 */
function folded(text: string, tag: string): string {
	return text.normalize('NFC').toLocaleLowerCase(tag).toLocaleUpperCase(tag);
}

/**
 * @param providers - The providers.
 * @param filter - What to look for.
 * @param tag - The BCP 47 tag of the language.
 * @returns Those that match, in the same order. The text is looked for in the company, the trades and
 *   the names of the contacts.
 */
function searchProviders(
	providers: readonly ListedProvider[],
	filter: ProviderFilter,
	tag: string,
): ListedProvider[] {
	const words = folded(filter.text, tag)
		.split(/\s+/u)
		.filter((word) => word !== '');
	return providers.filter(({ archivedAt, company, contacts, trades }) => {
		if (archivedAt !== null && !filter.archived) return false;
		if (filter.trade !== '' && !trades.some((trade) => sameName(trade, filter.trade))) return false;
		const fields = [company, ...trades, ...contacts.map(({ name }) => name)].map((field) =>
			folded(field, tag),
		);
		return words.every((word) => fields.some((field) => field.includes(word)));
	});
}

/**
 * @param providers - The providers.
 * @param tag - The BCP 47 tag the trades are sorted in.
 * @returns Each of their trades once.
 */
function tradesInUse(providers: readonly Pick<Provider, 'trades'>[], tag: string): string[] {
	const distinct: string[] = [];
	for (const trade of providers.flatMap(({ trades }) => trades)) {
		if (!distinct.some((known) => sameName(known, trade))) distinct.push(trade);
	}
	const collator = new Intl.Collator(tag);
	// oxlint-disable-next-line unicorn/no-array-sort -- an array of its own; the web app targets ES2022, without `toSorted`
	return distinct.sort((a, b) => collator.compare(a, b));
}

export type { ProviderFilter };
export { searchProviders, tradesInUse };
