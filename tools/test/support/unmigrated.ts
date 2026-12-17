/**
 * The files that still hold literal text, relative to the repository root, sorted. The guard in
 * `tools/test/no-literal-text.test.ts` fails when a file that is not listed holds literal text, and
 * when a listed file no longer does, so this list only shrinks. Each migration task removes the
 * files it moved into the message catalog; Task 13, the last one, deletes this file.
 */
export const UNMIGRATED: readonly string[] = [
	'apps/web/src/app/people/link-panel.html',
	'apps/web/src/app/people/people-page.html',
	'apps/web/src/app/people/people-problem-text.ts',
	'apps/web/src/app/people/person-dialog.html',
	'apps/web/src/app/people/person-status.ts',
	'packages/shared/src/access.ts',
	'packages/shared/src/roles.ts',
];
