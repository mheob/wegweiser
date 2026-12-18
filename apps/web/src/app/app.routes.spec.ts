import { isMessageKey } from '@wegweiser/shared';
import { describe, expect, it } from 'vite-plus/test';

import { routes } from '#/app.routes';

/** The parts of a route this check reads, so the check needs no mutable Angular type. */
interface RouteNode {
	readonly children?: readonly RouteNode[];
	readonly component?: unknown;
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
// The shell frames the pages; its pages carry the titles.
const untitledPages = all.filter(
	(route) => route.component !== undefined && route.title === undefined,
);

describe('the route table', () => {
	it('every route title is a message key', () => {
		// A title is a key of the German catalog, not text and not a resolver.
		expect(titled.filter((route) => !isMessageKey(route.title))).toStrictEqual([]);
		expect(titled).toHaveLength(8);
	});

	it('every page has a title', () => {
		expect(untitledPages.map((route) => route.path)).toStrictEqual(['']);
	});
});
