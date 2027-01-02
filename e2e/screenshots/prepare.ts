import { type APIRequestContext, expect, type Page } from '@playwright/test';
import {
	addDays,
	API_PATHS,
	auditListResponseSchema,
	type Locale,
	maintenanceListResponseSchema,
	projectListResponseSchema,
} from '@wegweiser/shared';

import type { Shot } from '#screenshots/shots';
import { seedField, seedOption, seedValue } from '#support/fields';
import {
	planEntry,
	seedConfirmed,
	seedDropped,
	seedEntry,
	seedPast,
	seedWeekly,
} from '#support/maintenance';
import { writeHeaders } from '#support/people';
import { type Seeded, seedProject, seedSubtask, seedTask } from '#support/projects';
import { listProviders, seedProvider } from '#support/providers';

/** A moment the pages never show; the clock stands still there so that no date or time varies. */
const FROZEN_AT = new Date('2026-06-15T10:00:00+02:00');
/** When every entry of the history happened, in the images. */
const ENTRY_AT = '2026-12-31T11:00:00.000Z';
const NO_CONTENT = 204;
const MASK_COLOR = '#e9e1d9';

/** Invented companies for the shot of the service providers. */
const PROVIDERS = [
	{ company: 'Beispiel Dachbau', phone: '+49 800 5550101', trades: ['Dach'] },
	{
		company: 'Grünwerk Gartenbau',
		phone: '+49 800 5550102',
		trades: ['Gartenpflege', 'Winterdienst'],
	},
	{ company: 'Müller Wärme GmbH', phone: '+49 800 5550103', trades: ['Heizung', 'Sanitär'] },
];

/** The entry whose next date is shown; the dates around the frozen day of the browser. */
const LIFT = 'Wartung Aufzug 1';
/** The entry whose weeks are shown. */
const WEEKLY = 'Sichtkontrolle Aufzug 1';

/** The invented project for the shots of the fields and the filter. */
const PROJECT = { project: 'Dachsanierung', task: 'Angebote einholen' };

const FILTERED_COMPANY = 'Beispiel Dachbau';
/** Its other tasks, with what they have in the fields: cents and a company of `PROVIDERS`. */
const TASKS = [
	{ amount: 1_250_000, company: FILTERED_COMPANY, name: 'Dach abdichten' },
	{ amount: 84_000, company: 'Müller Wärme GmbH', name: 'Rohre am Kamin verlegen' },
	{ amount: 36_050, company: FILTERED_COMPANY, name: 'Dachrinne reinigen' },
];
/** A sub-task of the first task, which has no company itself: the filter finds it through this one. */
const SUBTASK = 'Termin vor Ort';

/** Where and how a shot is taken. */
interface ShotContext {
	/** The `baseURL` fixture. */
	readonly baseURL: string | undefined;
	/** The language of the image. */
	readonly language: Locale;
}

/**
 * Sets the language: a signed-in person's is the one of the account, a visitor's the one of the
 * device (the app reads it from the device's settings before it starts). Also sets how wide the
 * sidebar is.
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function setLanguage(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	if (shot.signedOut !== true) {
		const saved = await page.request.put(API_PATHS.meLocale, {
			data: { locale: context.language },
			headers: writeHeaders(context.baseURL),
		});
		expect(saved.status(), await saved.text()).toBe(NO_CONTENT);
	}
	const settings = {
		language: context.language,
		// The list with its columns is wider than the page beside the open sidebar.
		sidebar: shot.project === 'filter' ? 'collapsed' : 'expanded',
	};
	await page.addInitScript((value) => {
		globalThis.localStorage.setItem('wg.settings', value);
	}, JSON.stringify(settings));
}

/**
 * Fills the list of service providers once: the shots of all languages share one database.
 *
 * @param page - The page of the admin.
 * @param context - Where and how the shot is taken.
 */
async function fillProviders(page: Page, context: ShotContext): Promise<void> {
	const known = await listProviders(page.request);
	if (known.length > 0) return;
	for (const provider of PROVIDERS) {
		// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
		await seedProvider(page.request, context.baseURL, provider);
	}
}

/**
 * The entries beside the lift: one overdue, one ahead.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 */
async function seedOtherEntries(
	request: APIRequestContext,
	baseURL: string | undefined,
): Promise<void> {
	await seedEntry(request, baseURL, {
		due: '2026-06-08',
		kind: 'inspection',
		name: 'Prüfung Blitzschutz',
		place: 'Dach',
	});
	await seedEntry(request, baseURL, {
		due: '2026-07-06',
		name: 'Wartung Heizungsanlage',
		place: 'Heizraum',
	});
}

/**
 * The entry whose page is shown, planned and with a line in its log.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @returns Its id.
 */
async function seedLift(request: APIRequestContext, baseURL: string | undefined): Promise<string> {
	const id = await seedEntry(request, baseURL, { due: '2026-07-14', name: LIFT, place: 'Haus A' });
	const day = '2026-06-29';
	await planEntry(request, baseURL, {
		appointment: day,
		id,
		outage: {
			from: { date: day, time: '08:00' },
			text: 'Der linke Aufzug steht still',
			until: { date: day, time: '12:00' },
		},
	});
	await seedPast(request, baseURL, { execution: { doneOn: '2026-04-14' }, id });
	return id;
}

/**
 * The weekly entry: confirmed up to the end of May, one week with a defect, one dropped and one
 * missing.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @returns Its id.
 */
async function seedWeeks(request: APIRequestContext, baseURL: string | undefined): Promise<string> {
	const first = '2026-01-05';
	const defect = '2026-02-23';
	const dropped = '2026-03-30';
	const missing = '2026-04-06';
	const id = await seedWeekly(request, baseURL, { due: first, name: WEEKLY, place: 'Haus A' });
	const weeks = Array.from({ length: 21 }, (_value, index) => addDays(first, 7 * index)).filter(
		(week) => week !== dropped && week !== missing,
	);
	await seedConfirmed(request, baseURL, {
		id,
		weeks: weeks.map((week) =>
			week === defect
				? { note: 'Licht flackert', result: 'defect', week }
				: { note: null, result: 'no_findings', week },
		),
	});
	await seedDropped(request, baseURL, { id, reason: 'Der Aufzug stand still.', weeks: [dropped] });
	return id;
}

/**
 * Fills the maintenance once: the shots of all languages share one database.
 *
 * @param page - The page of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @returns The ids of the entry of the lift and of the weekly one.
 */
async function fillMaintenance(
	page: Page,
	baseURL: string | undefined,
): Promise<Readonly<Record<NonNullable<Shot['maintenance']>, string>>> {
	const { request } = page;
	const listed = await request.get(API_PATHS.maintenance);
	const { entries } = maintenanceListResponseSchema.parse(await listed.json());
	const idOf = (wanted: string): string | undefined =>
		entries.find(({ name }) => name === wanted)?.id;
	const lift = idOf(LIFT);
	const weekly = idOf(WEEKLY);
	if (lift !== undefined && weekly !== undefined) return { lift, weekly };
	await seedOtherEntries(request, baseURL);
	return { lift: await seedLift(request, baseURL), weekly: await seedWeeks(request, baseURL) };
}

/**
 * Adds the other tasks and the sub-task to the invented project and fills them in.
 *
 * @param request - The API client of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @param seeded - The project with its first task.
 * @param fields - The ids of its fields.
 * @param fields.amount - The field for the costs.
 * @param fields.provider - The field for the company.
 */
// oxlint-disable-next-line eslint/max-params -- the fixtures, the project and its fields
async function seedTasks(
	request: APIRequestContext,
	baseURL: string | undefined,
	seeded: Seeded,
	fields: { readonly amount: string; readonly provider: string },
): Promise<void> {
	const { projectId, sectionId, taskId: parentId } = seeded;
	const providers = await listProviders(request);
	const choose = async (taskId: string, name: string): Promise<void> => {
		const value = providers.find(({ company }) => company === name)?.id ?? '';
		await seedValue(request, baseURL, {
			fieldId: fields.provider,
			request: { type: 'provider', value },
			taskId,
		});
	};
	const subtask = { name: SUBTASK, parentId, projectId };
	await choose(await seedSubtask(request, baseURL, subtask), FILTERED_COMPANY);
	for (const { amount: value, company, name } of TASKS) {
		// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other, in this order
		const taskId = await seedTask(request, baseURL, { name, projectId, sectionId });
		const amount = { type: 'amount', value } as const;
		// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
		await seedValue(request, baseURL, { fieldId: fields.amount, request: amount, taskId });
		// oxlint-disable-next-line eslint/no-await-in-loop -- one after the other
		await choose(taskId, company);
	}
}

/**
 * Creates the invented project with its fields and tasks.
 *
 * @param page - The page of the admin.
 * @param baseURL - The `baseURL` fixture.
 * @returns The id of the project.
 */
async function seedFilledProject(page: Page, baseURL: string | undefined): Promise<string> {
	const { request } = page;
	const seeded = await seedProject(request, baseURL, PROJECT);
	const { projectId } = seeded;
	const amount = await seedField(request, baseURL, projectId, { name: 'Kosten', type: 'amount' });
	const provider = await seedField(request, baseURL, projectId, {
		name: 'Firma',
		type: 'provider',
	});
	const fieldId = await seedField(request, baseURL, projectId, { name: 'Stand', type: 'choice' });
	await seedOption(request, baseURL, { fieldId, name: 'Angefragt' });
	await seedOption(request, baseURL, { fieldId, name: 'Beauftragt' });
	await seedTasks(request, baseURL, seeded, { amount, provider });
	return projectId;
}

/**
 * Fills in what a page shows, once: the shots of all languages share one database.
 *
 * @param page - The page of the admin.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 * @returns The page to open.
 */
async function fill(page: Page, shot: Shot, context: ShotContext): Promise<string> {
	// The tasks of the project name these companies.
	if (shot.providers === true || shot.project !== undefined) await fillProviders(page, context);
	if (shot.maintenance !== undefined) {
		const entries = await fillMaintenance(page, context.baseURL);
		return shot.route.replace(':id', entries[shot.maintenance]);
	}
	if (shot.project === undefined) return shot.route;
	const listed = await page.request.get(API_PATHS.projects);
	const { projects } = projectListResponseSchema.parse(await listed.json());
	const known = projects.find(({ name }) => name === PROJECT.project);
	return shot.route.replace(':id', known?.id ?? (await seedFilledProject(page, context.baseURL)));
}

/**
 * @param page - The settings of a project.
 */
async function scrollToFields(page: Page): Promise<void> {
	const card = page.locator('section[aria-labelledby="settings-fields-heading"]');
	await expect(card.getByRole('group').getByRole('listitem')).toHaveCount(2);
	await card.evaluate((element) => {
		element.scrollIntoView({ block: 'start' });
	});
}

/**
 * Filters the list by a company, by the ids of the controls: the words depend on the language.
 *
 * @param page - The list of the project.
 */
async function filterByCompany(page: Page): Promise<void> {
	await page.locator('#task-filter-button').click();
	await page.locator('#task-filter-field').selectOption({ label: 'Firma' });
	await page.getByRole('checkbox', { exact: true, name: FILTERED_COMPANY }).check();
	await page.locator('#task-filter-apply').click();
	await expect(page.locator('[id^="task-filter-entry-"]')).toHaveCount(1);
	await expect(page.locator('[data-task]')).toHaveCount(3);
	// The pointer would mark the row it is left on.
	await page.mouse.move(0, 0);
}

/**
 * @param page - The page of a weekly entry.
 */
async function scrollToWeeks(page: Page): Promise<void> {
	const title = page.locator('#weeks-title');
	await expect(title).toBeVisible();
	await title.evaluate((element) => {
		element.scrollIntoView({ block: 'start' });
	});
}

/**
 * Brings what the shot is about into view.
 *
 * @param page - The page of a shot.
 * @param shot - The shot.
 */
async function showSubject(page: Page, shot: Shot): Promise<void> {
	if (shot.maintenance === 'weekly') await scrollToWeeks(page);
	if (shot.project === 'fields') await scrollToFields(page);
	if (shot.project === 'filter') await filterByCompany(page);
}

/**
 * Gives the entries of the history a fixed date. A mask covers the date, but the columns beside it
 * move with its length.
 *
 * @param page - The page.
 */
async function fixHistoryDates(page: Page): Promise<void> {
	await page.route(`**${API_PATHS.auditPeople}*`, async (route) => {
		const response = await route.fetch();
		const history = auditListResponseSchema.parse(await response.json());
		const entries = history.entries.map((entry) => ({ ...entry, occurredAt: ENTRY_AT }));
		await route.fulfill({ json: { ...history, entries }, response });
	});
}

/**
 * Opens the page of a shot in the shown language, light, and waits
 * until it is quiet.
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function openShot(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	await setLanguage(page, shot, context);
	const route = await fill(page, shot, context);
	await page.clock.install({ time: FROZEN_AT });
	await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
	await page.goto(route);

	await expect(page.locator(`html[lang="${context.language}"]`)).toHaveCount(1);
	await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	await page.waitForLoadState('networkidle');
	await showSubject(page, shot);
	await page.evaluate(async () => {
		await document.fonts.ready;
	});
}

/**
 * Takes a shot: compares the page with the checked-in image, or writes it (`--update-snapshots`).
 *
 * @param page - The page.
 * @param shot - The shot.
 * @param context - Where and how it is taken.
 */
async function takeShot(page: Page, shot: Shot, context: ShotContext): Promise<void> {
	await fixHistoryDates(page);
	await openShot(page, shot, context);

	await expect(page).toHaveScreenshot([context.language, shot.file], {
		animations: 'disabled',
		caret: 'hide',
		mask: shot.mask === undefined ? [] : [page.getByText(shot.mask)],
		// A neutral tone of the app's surfaces, not Playwright's pink.
		maskColor: MASK_COLOR,
		// A little room for anti-aliasing. A count, not a share of the image, and a small one: one new
		// word, such as an entry in the sidebar, changes a few hundred pixels.
		maxDiffPixels: 50,
	});
}

export { takeShot };
