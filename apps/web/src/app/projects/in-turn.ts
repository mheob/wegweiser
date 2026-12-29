/**
 * Runs requests one after the other, so that the server gets two changes in the order the person made
 * them and the last one wins there too.
 *
 * @returns The function that waits for every earlier request and then sends.
 */
export function inTurn(): (send: () => Promise<void>) => Promise<void> {
	let last = Promise.resolve();
	return async (send) => {
		const before = last;
		const run = (async (): Promise<void> => {
			await before;
			await send();
		})();
		last = run;
		await run;
	};
}
