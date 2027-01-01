/**
 * @param entries - What to group.
 * @param keyOf - The group of an entry.
 * @returns The entries of each group in their order; a group without any is left out.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the entries are passed on
function groupBy<T, K>(
	entries: readonly T[],
	keyOf: (entry: T) => K,
): ReadonlyMap<K, readonly T[]> {
	const groups = new Map<K, T[]>();
	for (const entry of entries) {
		const key = keyOf(entry);
		const group = groups.get(key);
		if (group === undefined) groups.set(key, [entry]);
		else group.push(entry);
	}
	return groups;
}

export { groupBy };
