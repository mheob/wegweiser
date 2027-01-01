/* oxlint-disable typescript/prefer-readonly-parameter-types -- DOM types are mutable */
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { ProjectDetail } from '@wegweiser/shared';

import { ProjectPage } from '#/projects/project-page';
import { EXAMPLE_PROJECT } from '#/projects/testing/example-project';
import type { FakeProjectsApi } from '#/projects/testing/fake-projects-api';
import {
	type Fakes,
	type ProjectPageOptions,
	projectPageProviders,
} from '#/projects/testing/project-page-providers';
import { drag, FakeTransfer, place } from '#/tasks/testing/drag';
import type { FakeTasksApi } from '#/tasks/testing/fake-tasks-api';
import { settled } from '#/tasks/testing/settled';
import { ViewSettings } from '#/tasks/view-settings';

/** The rendered project page, with the list or the board in it. */
interface Page {
	readonly fixture: ComponentFixture<ProjectPage>;
	readonly host: HTMLElement;
	readonly tasks: FakeTasksApi;
	readonly projects: FakeProjectsApi;
}

/**
 * @param value - What the page should have.
 * @param name - What to call it in the failure.
 * @returns It.
 */
function found<T>(value: T | null | undefined, name: string): T {
	if (value === null || value === undefined) throw new Error(`The page has no ${name}.`);
	return value;
}

/** The height of every task in a drag; jsdom has no layout. */
const TASK_HEIGHT = 100;

/** @returns The page in the document, so elements can have the focus. */
function open(): Pick<Page, 'fixture' | 'host'> {
	const fixture = TestBed.createComponent(ProjectPage);
	const host: unknown = fixture.nativeElement;
	if (!(host instanceof HTMLElement)) throw new TypeError('The page has no element.');
	document.body.append(host);
	return { fixture, host };
}

async function render(options: ProjectPageOptions = {}): Promise<Page> {
	const fakes: Fakes = {};
	TestBed.configureTestingModule({ providers: projectPageProviders(options, fakes) });
	const { fixture, host } = open();
	await fixture.whenStable();
	return {
		fixture,
		host,
		projects: found(fakes.projects, 'projects'),
		tasks: found(fakes.tasks, 'tasks'),
	};
}

/**
 * Leaves the page and opens it again, in the same app. It may still wait for answers.
 *
 * @param page - The page to leave.
 * @param project - What its project is by then.
 * @returns The new page.
 */
function reopen(page: Page, project: ProjectDetail): Page {
	page.fixture.destroy();
	page.projects.detail.set(project);
	return { ...page, ...open() };
}

const textOf = (element: Element | null | undefined): string =>
	element?.textContent.replaceAll(/\s+/gu, ' ').trim() ?? '';

function byId(host: HTMLElement, id: string): HTMLElement {
	return found(host.querySelector<HTMLElement>(`#${id}`), id);
}

function field(host: HTMLElement, id: string): HTMLInputElement {
	return found(host.querySelector<HTMLInputElement>(`input#${id}`), id);
}

const check = (host: HTMLElement, id: string): HTMLInputElement => field(host, `task-check-${id}`);

const row = (host: HTMLElement, id: string): HTMLElement => byId(host, `task-row-${id}`);

async function change(page: Page, settings: Parameters<ViewSettings['change']>[0]): Promise<void> {
	TestBed.inject(ViewSettings).change(settings);
	await page.fixture.whenStable();
}

async function answer(page: Page, call: number, refusal?: 'not_found'): Promise<void> {
	page.tasks.calls[call]?.answer(refusal);
	await settled();
	await page.fixture.whenStable();
}

/**
 * The answer of a reload: the same project with other tasks.
 *
 * @param page - The rendered page.
 * @param tasks - The tasks the load answers.
 */
async function arrive(page: Page, tasks: ProjectDetail['tasks']): Promise<void> {
	page.projects.detail.set({ ...EXAMPLE_PROJECT, tasks });
	await page.fixture.whenStable();
}

async function openMove(page: Page, id: string): Promise<HTMLElement> {
	byId(page.host, `task-move-${id}`).click();
	await page.fixture.whenStable();
	return byId(page.host, `task-move-menu-${id}`);
}

const menuButtons = (menu: HTMLElement): string[] =>
	[...menu.querySelectorAll('button')].map((button) => textOf(button));

function press(menu: HTMLElement, label: string): void {
	const buttons = [...menu.querySelectorAll('button')];
	found(
		buttons.find((entry) => textOf(entry) === label),
		label,
	).click();
}

function placeTasks(host: HTMLElement): void {
	for (const [index, entry] of [...host.querySelectorAll('[data-task]')].entries()) {
		place(entry, index * TASK_HEIGHT, TASK_HEIGHT);
	}
}

/**
 * Drags a task by its grip onto another task or section; every task is 100 high, in the order shown.
 *
 * @param page - The rendered page.
 * @param id - The dragged task.
 * @param onto - Where it is dropped, and at which height.
 * @param onto.target - The id of the element.
 * @param onto.clientY - The height of the pointer.
 */
async function dragTask(
	page: Page,
	id: string,
	onto: { readonly target: string; readonly clientY: number },
): Promise<void> {
	placeTasks(page.host);
	const transfer = new FakeTransfer();
	const grip = found(row(page.host, id).querySelector('[data-drag-grip]'), 'grip');
	drag(grip, 'dragstart', { transfer });
	await page.fixture.whenStable();
	const target = byId(page.host, onto.target);
	drag(target, 'dragover', { clientY: onto.clientY, transfer });
	drag(target, 'drop', { clientY: onto.clientY, transfer });
	drag(grip, 'dragend', { transfer });
	await page.fixture.whenStable();
}

const moves = (page: Page): unknown[] => page.tasks.calls.map((call) => call.args);

export type { Page };
export {
	answer,
	arrive,
	byId,
	change,
	check,
	dragTask,
	field,
	menuButtons,
	moves,
	openMove,
	press,
	render,
	reopen,
	row,
	textOf,
};
