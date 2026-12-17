/**
 * The files that still hold literal text, relative to the repository root, sorted. The guard in
 * `tools/test/no-literal-text.test.ts` fails when a file that is not listed holds literal text, and
 * when a listed file no longer does, so this list only shrinks. Each migration task removes the
 * files it moved into the message catalog; Task 13, the last one, deletes this file.
 */
export const UNMIGRATED: readonly string[] = [
	'apps/web/src/app/app.routes.ts',
	'apps/web/src/app/auth/invitation-page.html',
	'apps/web/src/app/auth/invitation-page.ts',
	'apps/web/src/app/auth/password-setup.html',
	'apps/web/src/app/auth/password-setup.ts',
	'apps/web/src/app/auth/problem-alert.html',
	'apps/web/src/app/auth/problem-text.ts',
	'apps/web/src/app/auth/qr-code.html',
	'apps/web/src/app/auth/setup-page.html',
	'apps/web/src/app/auth/setup-page.ts',
	'apps/web/src/app/auth/sign-in-page.html',
	'apps/web/src/app/auth/sign-in-page.ts',
	'apps/web/src/app/auth/sso-buttons.ts',
	'apps/web/src/app/auth/totp-enrollment.html',
	'apps/web/src/app/auth/totp-enrollment.ts',
	'apps/web/src/app/pages/not-found-page.html',
	'apps/web/src/app/pages/overview-page.html',
	'apps/web/src/app/people/link-panel.html',
	'apps/web/src/app/people/people-page.html',
	'apps/web/src/app/people/people-problem-text.ts',
	'apps/web/src/app/people/person-dialog.html',
	'apps/web/src/app/people/person-status.ts',
	'apps/web/src/app/settings/security-page.html',
	'apps/web/src/app/settings/security-page.ts',
	'apps/web/src/app/settings/settings-page.html',
	'apps/web/src/app/settings/settings-page.ts',
	'apps/web/src/app/shell/nav-items.ts',
	'apps/web/src/app/shell/shell.html',
	'apps/web/src/app/ui/passkey-name.ts',
	'apps/web/src/app/ui/status.ts',
	'packages/shared/src/access.ts',
	'packages/shared/src/roles.ts',
];
