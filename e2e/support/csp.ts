import { type BrowserContext, expect, type Page, type Response } from '@playwright/test';

declare global {
	interface Window {
		/** The `securitypolicyviolation` events of the page, collected by the init script. */
		cspViolations?: string[];
	}
}

/**
 * Collects the policy violations of every page of the context from its first script on.
 *
 * @param context - The browser context.
 */
async function collectViolations(context: BrowserContext): Promise<void> {
	await context.addInitScript(() => {
		window.cspViolations = [];
		document.addEventListener('securitypolicyviolation', (event) => {
			window.cspViolations?.push(`${event.violatedDirective}: ${event.blockedURI}`);
		});
	});
}

/**
 * @param page - The page.
 * @returns The violations of the page so far, after its requests have settled.
 */
async function violations(page: Page): Promise<string[]> {
	await page.waitForLoadState('networkidle');
	return page.evaluate(() => window.cspViolations ?? []);
}

/**
 * A page without the header would pass the violation check: the check proves nothing without it.
 *
 * @param response - The answer of the page's navigation.
 */
function expectPolicy(response: Response | null): void {
	const policy = response?.headers()['content-security-policy'];

	expect(policy, 'Content-Security-Policy').toBeDefined();
	expect(policy).toContain("script-src 'self'");
	expect(policy).toContain("require-trusted-types-for 'script'");
}

export { collectViolations, expectPolicy, violations };
