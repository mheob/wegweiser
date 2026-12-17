import type { FormOfAddress } from '@wegweiser/shared';

/**
 * Picks the text for the form of address.
 *
 * @param texts - The text for "du" and the text for "Sie".
 * @param texts.du - The text for people with the role Beirat.
 * @param texts.Sie - The text for everyone else.
 * @param address - The form of address of the person.
 * @returns The matching text.
 */
export function byAddress<T>(
	texts: { readonly du: T; readonly Sie: T },
	address: FormOfAddress,
): T {
	return texts[address];
}
