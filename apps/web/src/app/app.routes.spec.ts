import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { isMessageKey } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { routes } from '#/app.routes';
import { ADMIN_ME, BOARD_ME } from '#/auth/testing/example-people';
import { provideFakeSession } from '#/auth/testing/fake-session-store';

/** The parts of a route this check reads, so the check needs no mutable Angular type. */
interface RouteNode {
	readonly canActivate?: readonly unknown[];
	readonly canMatch?: readonly unknown[];
	readonly children?: readonly RouteNode[];
	readonly component?: unknown;
	readonly loadComponent?: unknown;
	readonly path?: string;
	readonly title?: unknown;
}

/**
 * @param list - Routes, which may have children.
 * @returns Every route in the tree, children included.
 */
function walk(list: readonly RouteNode[]): readonly RouteNode[] {
	return list.flatMap((route) => [route, ...walk(route.children ?? [])]);
}

const all = walk(routes);
const isGuard = (guard: unknown): guard is () => Promise<unknown> => typeof guard === 'function';
const providerGuards = all
	.filter((route) => (route.path ?? '').startsWith('dienstleister'))
	.flatMap((route) => route.canActivate ?? [])
	.filter((guard) => isGuard(guard));
const maintenanceGuards = all
	.filter((route) => (route.path ?? '').startsWith('wartung'))
	.flatMap((route) => route.canActivate ?? [])
	.filter((guard) => isGuard(guard));
const titled = all.filter((route) => route.title !== undefined);
// The shell frames the pages, and the task route holds two addresses; their children carry the titles.
const untitledPages = all.filter(
	(route) => (route.component ?? route.loadComponent) !== undefined && route.title === undefined,
);

describe('the route table', () => {
	it('every route title is a message key', () => {
		// A title is a key of the German catalog, not text and not a resolver.
		expect(titled.filter((route) => !isMessageKey(route.title))).toStrictEqual([]);
		// The help pages are mounted twice, in the shell and in the plain layout.
		expect(titled).toHaveLength(24);
	});

	it('mounts the help pages in the shell and in the plain layout', () => {
		const mounts = all.filter((route) => route.path === 'hilfe');

		expect(mounts).toHaveLength(2);
		expect(mounts.map((route) => route.children?.map((child) => child.path))).toStrictEqual([
			['', 'begriffe', ':guide'],
			['', 'begriffe', ':guide'],
		]);
		// Only the shell mount is matched by a guard: the plain layout takes everyone else.
		expect(mounts.map((route) => route.canMatch?.length)).toStrictEqual([1, undefined]);
	});

	it('every page has a title', () => {
		expect(untitledPages.map((route) => route.path)).toStrictEqual(['hilfe', 'hilfe', '', '']);
	});

	it.each([
		{ answers: ['true', 'true'], me: BOARD_ME, name: 'opens the maintenance for the board' },
		{
			answers: ['/', '/'],
			me: ADMIN_ME,
			name: 'keeps an admin without the role out of the maintenance',
		},
	])('$name', async ({ answers, me }) => {
		TestBed.configureTestingModule({ providers: [provideFakeSession(me), provideRouter([])] });
		const results = await TestBed.runInInjectionContext(async () =>
			Promise.all(maintenanceGuards.map(async (guard) => guard())),
		);

		expect(results.map(String)).toStrictEqual(answers);
	});

	it('guards the list of the service providers and the page of one', () => {
		expect(providerGuards).toHaveLength(2);
	});

	it.each([
		{ answer: 'true', me: BOARD_ME, name: 'opens the service providers for the board' },
		{ answer: '/', me: ADMIN_ME, name: 'sends an admin without a further role to the overview' },
	])('$name', async ({ answer, me }) => {
		TestBed.configureTestingModule({ providers: [provideFakeSession(me), provideRouter([])] });
		const results = await TestBed.runInInjectionContext(async () =>
			Promise.all(providerGuards.map(async (guard) => guard())),
		);

		// A redirect is a `UrlTree`, which writes itself as its address.
		expect(results.map(String)).toStrictEqual([answer, answer]);
	});
});
