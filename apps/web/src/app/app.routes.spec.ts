import { isMessageKey } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { routes } from '#/app.routes';

/** The parts of a route this check reads, so the check needs no mutable Angular type. */
interface RouteNode {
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
		expect(titled).toHaveLength(19);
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
});
