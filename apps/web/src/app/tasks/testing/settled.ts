/**
 * Waits until every answer that is already given has passed through its promises.
 *
 * @returns When the next task of the event loop starts.
 */
export async function settled(): Promise<void> {
	// oxlint-disable-next-line promise/avoid-new -- a timer has no promise of its own
	await new Promise<void>((resolve) => {
		setTimeout(resolve, 0);
	});
}

/**
 * @returns A promise and the function that fulfills it.
 */
export function deferred<T>(): {
	readonly promise: Promise<T>;
	readonly resolve: (value: T) => void;
} {
	const holder: { resolve?: (value: T) => void } = {};
	// oxlint-disable-next-line promise/avoid-new -- the web app targets ES2022, without `withResolvers`
	const promise = new Promise<T>((resolve) => {
		holder.resolve = resolve;
	});
	return {
		promise,
		resolve: (value) => {
			holder.resolve?.(value);
		},
	};
}
