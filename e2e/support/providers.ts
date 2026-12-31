import { type APIRequestContext, type Locator, type Page, expect } from '@playwright/test';
import {
	API_PATHS,
	createdResponseSchema,
	type Provider,
	type ProviderInput,
	providerListResponseSchema,
	providerSchema,
	type UpdateProviderRequest,
} from '@wegweiser/shared';

import { writeHeaders } from '#support/people';

const CREATED = 201;

/**
 * @param page - A page in the shell; on a narrow screen the projects page.
 * @returns The entry of the service providers: in the sidebar, or on a narrow screen the link of the
 *   projects page.
 */
const providersEntry = (page: Page): Locator =>
	page.getByRole('link', { exact: true, name: 'Dienstleister' }).filter({ visible: true });

/**
 * Opens the list the way a person does on their screen.
 *
 * @param page - A page of a person who may see the service providers.
 */
async function openProviders(page: Page): Promise<void> {
	await page.goto('/projekte');
	await providersEntry(page).click();
	await expect(page).toHaveURL(/\/dienstleister$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Dienstleister' })).toBeVisible();
}

/**
 * Creates a service provider through the API.
 *
 * @param request - The API client of someone from the Beirat or the property management.
 * @param baseURL - The `baseURL` fixture.
 * @param provider - The company, and the details that matter; the others stay empty.
 * @returns Its id.
 */
async function seedProvider(
	request: APIRequestContext,
	baseURL: string | undefined,
	provider: Readonly<Partial<ProviderInput>> & { readonly company: string },
): Promise<string> {
	const empty = { address: null, contacts: [], email: null, note: null, phone: null, trades: [] };
	const created = await request.post(API_PATHS.providers, {
		data: { ...empty, ...provider },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	return createdResponseSchema.parse(await created.json()).id;
}

/**
 * @param request - The API client of someone from the Beirat or the property management.
 * @returns Every service provider.
 */
async function listProviders(request: APIRequestContext): Promise<Provider[]> {
	const response = await request.get(API_PATHS.providers);
	expect(response.ok(), `listing the providers: ${response.status()}`).toBe(true);
	return providerListResponseSchema.parse(await response.json()).providers;
}

/**
 * Changes a service provider through the API, as someone else would meanwhile.
 *
 * @param request - The API client of someone from the Beirat or the property management.
 * @param baseURL - The `baseURL` fixture.
 * @param change - The provider and its new values.
 * @param change.id - The provider.
 * @param change.values - The details to change.
 */
async function changeProvider(
	request: APIRequestContext,
	baseURL: string | undefined,
	change: { readonly id: string; readonly values: Readonly<Partial<ProviderInput>> },
): Promise<void> {
	const path = `${API_PATHS.providers}/${change.id}`;
	const response = await request.get(path);
	const { address, company, contacts, email, note, phone, revision, trades } = providerSchema.parse(
		await response.json(),
	);
	const data: UpdateProviderRequest = {
		address,
		company,
		contacts,
		email,
		note,
		phone,
		revision,
		trades,
		...change.values,
	};
	const changed = await request.put(path, { data, headers: writeHeaders(baseURL) });
	expect(changed.ok(), `changing the provider: ${changed.status()}`).toBe(true);
}

export { changeProvider, listProviders, openProviders, providersEntry, seedProvider };
