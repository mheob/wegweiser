import { type APIRequestContext, expect, type Locator, type Page } from '@playwright/test';
import {
	API_PATHS,
	type ConfirmWeeksRequest,
	createdResponseSchema,
	type CreateMaintenanceRequest,
	type Execution,
	type MaintenanceDetail,
	maintenanceDetailSchema,
	type Outage,
	uploadTicketSchema,
} from '@wegweiser/shared';

import { writeHeaders } from '#support/people';

const CREATED = 201;
const NO_CONTENT = 204;

/** What matters of an entry; the rest is a quarterly maintenance of the property management. */
type SeedEntry = Partial<CreateMaintenanceRequest> &
	Pick<CreateMaintenanceRequest, 'due' | 'name' | 'place'>;

/**
 * @param page - A page in the shell; on a narrow screen the projects page.
 * @returns The entry of the maintenance: in the sidebar, or on a narrow screen the link of the
 *   projects page.
 */
const maintenanceLink = (page: Page): Locator =>
	page.getByRole('link', { exact: true, name: 'Wartung' }).filter({ visible: true });

/**
 * Opens the overview the way a person does on their screen.
 *
 * @param page - A page of a person who may see the maintenance.
 */
async function openMaintenance(page: Page): Promise<void> {
	await page.goto('/projekte');
	await maintenanceLink(page).click();
	await expect(page).toHaveURL(/\/wartung$/u);
	await expect(page.getByRole('heading', { level: 1, name: 'Wartung' })).toBeVisible();
}

/**
 * @param request - The API client of someone from the Beirat.
 * @param id - An entry.
 * @returns The entry as it is now.
 */
async function entryDetail(request: APIRequestContext, id: string): Promise<MaintenanceDetail> {
	const response = await request.get(`${API_PATHS.maintenance}/${id}`);
	expect(response.ok(), `reading the entry: ${response.status()}`).toBe(true);
	return maintenanceDetailSchema.parse(await response.json());
}

/**
 * Creates an entry through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param entry - Its name, place and next date, and what else matters.
 * @returns Its id.
 */
async function seedEntry(
	request: APIRequestContext,
	baseURL: string | undefined,
	entry: Readonly<SeedEntry>,
): Promise<string> {
	const preset: Omit<CreateMaintenanceRequest, 'due' | 'name' | 'place'> = {
		announceDays: 7,
		interval: { count: 3, unit: 'month' },
		kind: 'maintenance',
		note: null,
		performer: 'property_management',
		providerId: null,
		reportExpected: true,
		responsibleIds: [],
	};
	const created = await request.post(API_PATHS.maintenance, {
		data: { ...preset, ...entry },
		headers: writeHeaders(baseURL),
	});
	expect(created.status()).toBe(CREATED);
	return createdResponseSchema.parse(await created.json()).id;
}

/**
 * Creates an entry with a check in every week through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param entry - Its name, its place and a day of the first week.
 * @returns Its id.
 */
async function seedWeekly(
	request: APIRequestContext,
	baseURL: string | undefined,
	entry: Readonly<SeedEntry>,
): Promise<string> {
	return seedEntry(request, baseURL, {
		announceDays: null,
		interval: { count: 1, unit: 'week' },
		kind: 'own_check',
		performer: 'house_staff',
		reportExpected: false,
		...entry,
	});
}

/**
 * Confirms weeks of a weekly entry through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param confirmed - The entry and its weeks.
 * @param confirmed.id - The entry.
 * @param confirmed.weeks - Their Mondays and what was found.
 */
async function seedConfirmed(
	request: APIRequestContext,
	baseURL: string | undefined,
	confirmed: { readonly id: string; readonly weeks: ConfirmWeeksRequest['weeks'] },
): Promise<void> {
	const { revision } = await entryDetail(request, confirmed.id);
	const response = await request.post(`${API_PATHS.maintenance}/${confirmed.id}/weeks/confirm`, {
		data: { revision, weeks: confirmed.weeks },
		headers: writeHeaders(baseURL),
	});
	expect(response.ok(), `confirming the weeks: ${response.status()}`).toBe(true);
}

/**
 * Drops weeks of a weekly entry through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param dropped - The entry and its weeks.
 * @param dropped.id - The entry.
 * @param dropped.reason - Why nobody checked.
 * @param dropped.weeks - Their Mondays.
 */
async function seedDropped(
	request: APIRequestContext,
	baseURL: string | undefined,
	dropped: { readonly id: string; readonly reason: string; readonly weeks: string[] },
): Promise<void> {
	const { id, reason, weeks } = dropped;
	const { revision } = await entryDetail(request, id);
	const response = await request.post(`${API_PATHS.maintenance}/${id}/weeks/drop`, {
		data: { reason, revision, weeks },
		headers: writeHeaders(baseURL),
	});
	expect(response.ok(), `dropping the weeks: ${response.status()}`).toBe(true);
}

/**
 * @param request - The API client of someone from the Beirat.
 * @param id - An entry with an open date.
 * @returns The id of the open date and the revision of the entry.
 */
async function openDateOf(
	request: APIRequestContext,
	id: string,
): Promise<{ readonly dateId: string; readonly revision: number }> {
	const { dates, revision } = await entryDetail(request, id);
	const open = dates.find(({ state }) => state === 'open');
	if (open === undefined) throw new Error('The entry has no open date');
	return { dateId: open.id, revision };
}

/**
 * Records the appointment and the outage of the open date through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param plan - The entry and what is planned.
 * @param plan.id - The entry.
 * @param plan.appointment - The day of the appointment.
 * @param plan.outage - What is out of service.
 */
async function planEntry(
	request: APIRequestContext,
	baseURL: string | undefined,
	plan: { readonly id: string; readonly appointment: string; readonly outage: Outage },
): Promise<void> {
	const headers = writeHeaders(baseURL);
	const first = await openDateOf(request, plan.id);
	const date = `${API_PATHS.maintenance}/dates/${first.dateId}`;
	const appointment = await request.put(`${date}/appointment`, {
		data: { appointment: { date: plan.appointment, time: '09:00' }, revision: first.revision },
		headers,
	});
	expect(appointment.ok(), `the appointment: ${appointment.status()}`).toBe(true);
	const { revision } = await openDateOf(request, plan.id);
	const outage = await request.put(`${date}/outage`, {
		data: { outage: plan.outage, revision },
		headers,
	});
	expect(outage.ok(), `the outage: ${outage.status()}`).toBe(true);
}

/**
 * Records an execution from before through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param past - The entry and the execution.
 * @param past.id - The entry.
 * @param past.execution - What happened, and the day.
 * @returns The id of the new line of the log.
 */
async function seedPast(
	request: APIRequestContext,
	baseURL: string | undefined,
	past: {
		readonly id: string;
		readonly execution: Readonly<Partial<Execution>> & { doneOn: string };
	},
): Promise<string> {
	const preset = { note: null, participants: null, reportSeen: false, result: 'no_findings' };
	const { revision } = await entryDetail(request, past.id);
	const response = await request.post(`${API_PATHS.maintenance}/${past.id}/past`, {
		data: { ...preset, ...past.execution, revision },
		headers: writeHeaders(baseURL),
	});
	expect(response.ok(), `the earlier execution: ${response.status()}`).toBe(true);
	const { dates } = maintenanceDetailSchema.parse(await response.json());
	const added = dates.find(({ doneOn }) => doneOn === past.execution.doneOn);
	if (added === undefined) throw new Error('The execution is not in the log');
	return added.id;
}

/**
 * Attaches a text file to a done date through the API.
 *
 * @param request - The API client of someone from the Beirat.
 * @param baseURL - The `baseURL` fixture.
 * @param file - The date and the name of the file.
 * @param file.dateId - The done date.
 * @param file.name - The name.
 * @returns The id of the file.
 */
async function seedDateFile(
	request: APIRequestContext,
	baseURL: string | undefined,
	file: { readonly dateId: string; readonly name: string },
): Promise<string> {
	const headers = writeHeaders(baseURL);
	const bytes = Buffer.from('Beispielbericht ohne Befund\n');
	const announced = await request.post(`${API_PATHS.maintenance}/dates/${file.dateId}/files`, {
		data: { name: file.name, size: bytes.length, type: 'text/plain' },
		headers,
	});
	expect(announced.status()).toBe(CREATED);
	const { id, upload } = uploadTicketSchema.parse(await announced.json());
	const sent = await request.put(upload.url, {
		data: bytes,
		headers: { ...headers, ...upload.headers },
	});
	expect(sent.status()).toBe(NO_CONTENT);
	const confirmed = await request.post(`${API_PATHS.maintenance}/files/${id}/confirm`, { headers });
	expect(confirmed.status()).toBe(NO_CONTENT);
	return id;
}

export {
	entryDetail,
	maintenanceLink,
	openDateOf,
	openMaintenance,
	planEntry,
	seedConfirmed,
	seedDateFile,
	seedDropped,
	seedEntry,
	seedPast,
	seedWeekly,
};
