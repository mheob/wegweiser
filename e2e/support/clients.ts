import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

// The Docker stack runs without a proxy, so Better Auth keys its rate limits on `X-Forwarded-For`
// and, without the header, puts every client into one bucket per path (three sign-ins per 10 s for
// all tests together). Each test and each extra context therefore sends its own address. The
// addresses come from the three ranges for documentation (RFC 5737), never a real client.

const RANGES = ['192.0.2', '198.51.100', '203.0.113'] as const;
/** `.1` to `.254` of each range. */
const HOSTS_PER_RANGE = 254;
const ADDRESS_COUNT = RANGES.length * HOSTS_PER_RANGE;

/** One empty directory per address in use: `mkdir` is atomic across the worker processes. */
const CLAIMS = path.join(import.meta.dirname, '..', '.auth', 'clients');

/** Where this process starts looking: the addresses before it are taken. */
const search = { next: 0 };

/**
 * @param index - A number below `ADDRESS_COUNT`.
 * @returns The address with that number.
 */
function addressAt(index: number): string {
	const range = RANGES[Math.floor(index / HOSTS_PER_RANGE)];
	return `${range}.${(index % HOSTS_PER_RANGE) + 1}`;
}

/**
 * @param error - Anything thrown.
 * @returns Whether it is the error of a directory that exists.
 */
function isTaken(error: unknown): boolean {
	return error instanceof Error && 'code' in error && error.code === 'EEXIST';
}

/** Frees every address; the global setup calls it once per run. */
async function resetClientAddresses(): Promise<void> {
	await rm(CLAIMS, { force: true, recursive: true });
}

/**
 * Takes an address no other client of this run has used, so that no two clients share a rate limit.
 *
 * @returns The address, for the `X-Forwarded-For` header.
 * @throws {Error} When every address of the ranges is taken.
 */
async function claimClientAddress(): Promise<string> {
	await mkdir(CLAIMS, { recursive: true });
	for (let index = search.next; index < ADDRESS_COUNT; index += 1) {
		try {
			await mkdir(path.join(CLAIMS, String(index)));
			search.next = index + 1;
			return addressAt(index);
		} catch (error) {
			if (!isTaken(error)) throw error;
		}
	}
	throw new Error(`All ${ADDRESS_COUNT} client addresses are taken: delete e2e/.auth/clients`);
}

/**
 * @returns The headers of a client with an address of its own.
 */
async function clientHeaders(): Promise<{ readonly 'X-Forwarded-For': string }> {
	return { 'X-Forwarded-For': await claimClientAddress() };
}

export { clientHeaders, resetClientAddresses };
