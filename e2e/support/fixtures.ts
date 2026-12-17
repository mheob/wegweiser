import {
	type APIRequestContext,
	type Browser,
	type BrowserContext,
	type PlaywrightWorkerArgs,
	type TestInfo,
	test as base,
} from '@playwright/test';

import { clientHeaders } from '#support/clients';
import { SIGNED_OUT } from '#support/stack';

/**
 * Playwright's `test`, where each test is a client with an address of its own (see
 * `#support/clients`): its `page`, its `context` and its `request` send the same `X-Forwarded-For`.
 * Every spec imports `test` from here.
 */
export const test = base.extend({
	// oxlint-disable-next-line eslint/no-empty-pattern -- Playwright reads a fixture's dependencies from this pattern
	extraHTTPHeaders: async ({}, use) => {
		await use(await clientHeaders());
	},
});

export { expect } from '@playwright/test';

/**
 * A browser context for another person in the same test: signed out, with an address of its own.
 * Every other option (base URL, locale, viewport) comes from the project.
 *
 * @param browser - The `browser` fixture.
 * @returns The context; the test closes it, or Playwright does at the end of the test.
 */
export async function newPersonContext(browser: Browser): Promise<BrowserContext> {
	return browser.newContext({ extraHTTPHeaders: await clientHeaders(), storageState: SIGNED_OUT });
}

/**
 * An API client for another person in the same test: signed out, with an address of its own.
 *
 * @param playwright - The `playwright` fixture.
 * @returns The client; the test disposes of it.
 */
export async function newPersonRequest(
	playwright: PlaywrightWorkerArgs['playwright'],
): Promise<APIRequestContext> {
	return playwright.request.newContext({
		extraHTTPHeaders: await clientHeaders(),
		storageState: SIGNED_OUT,
	});
}

/**
 * An invented e-mail address that no other test, project, repetition or retry uses: the projects and
 * the workers share one database, and an address can be invited only once.
 *
 * @param testInfo - The test.
 * @param person - The local part, for example `max.muster`.
 * @param tag - Tells the people of one test apart, for example `reset`.
 * @returns The address at `example.org`.
 */
export function exampleEmail(testInfo: TestInfo, person: string, tag: string): string {
	const run = `${testInfo.repeatEachIndex}-${testInfo.retry}`;
	return `${person}+${testInfo.project.name}-${tag}-${run}@example.org`;
}
