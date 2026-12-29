/**
 * @returns A `Storage` that lives in memory, for specs and stories.
 */
export function memoryStorage(): Storage {
	const items = new Map<string, string>();
	return {
		clear: () => {
			items.clear();
		},
		getItem: (key: string) => items.get(key) ?? null,
		key: (index: number) => [...items.keys()][index] ?? null,
		get length() {
			return items.size;
		},
		removeItem: (key: string) => {
			items.delete(key);
		},
		setItem: (key: string, value: string) => {
			items.set(key, value);
		},
	};
}
