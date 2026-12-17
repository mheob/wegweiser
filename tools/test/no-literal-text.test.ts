/* oxlint-disable no-template-curly-in-string -- the fixtures are TypeScript source with template literals */
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vite-plus/test';

import {
	byPath,
	codeFindings,
	isExempt,
	offenders,
	scan,
	staleEntries,
	templateFindings,
} from '#test/literal-text';
import { UNMIGRATED } from '#test/unmigrated';

/*
 * Every text a person reads comes from the message catalog, so neither a template nor a piece of
 * code outside it may hold German. While the first pages are still being moved, `UNMIGRATED` lists
 * the files that are not moved yet; a file in it is exempt, and the guard fails when it no longer
 * needs to be. The detector is in `support/literal-text.ts`; its own tests come first.
 */

const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const scanned = scan(ROOT);

describe('the detector: templates', () => {
	it('flags a text node, also inside control flow and ng-template', () => {
		expect(templateFindings('<h1>Willkommen</h1>')).toHaveLength(1);
		expect(templateFindings('@if (open()) { <p>Hallo Welt</p> }')).toHaveLength(1);
		expect(templateFindings('@for (item of items; track item) { <li>Eintrag</li> }')).toHaveLength(
			1,
		);
		expect(templateFindings('<ng-template #t><span>Schließen</span></ng-template>')).toHaveLength(
			1,
		);
		expect(templateFindings('<p>Save</p>')).toHaveLength(1);
	});

	it('flags the fixed text around an interpolation', () => {
		expect(templateFindings('<span>Version {{ version }}</span>')).toHaveLength(1);
		expect(templateFindings('<span>{{ count }} Personen</span>')).toHaveLength(1);
	});

	it.each(['aria-label', 'aria-description', 'placeholder', 'title', 'alt', 'label'])(
		'flags a static %s',
		(attribute) => {
			expect(templateFindings(`<input ${attribute}="Suche nach Namen" />`)).toHaveLength(1);
		},
	);

	it('flags a text attribute with an interpolation or a German literal binding', () => {
		expect(templateFindings('<button title="Zeile {{ row }} löschen"></button>')).toHaveLength(1);
		expect(
			templateFindings(`<nav [attr.aria-label]="'Hauptnavigation für Beirat'"></nav>`),
		).toHaveLength(1);
		expect(templateFindings(`<p [title]="'Größe'"></p>`)).toHaveLength(1);
	});

	it('passes interpolation-only text, punctuation, keys and pipes', () => {
		expect(templateFindings('<span>{{ person.name }}</span>')).toStrictEqual([]);
		expect(templateFindings('<span>{{ a }} · {{ b }} – {{ c }}</span>')).toStrictEqual([]);
		expect(templateFindings(`<legend>{{ 'settings.language.legend' | t }}</legend>`)).toStrictEqual(
			[],
		);
		expect(templateFindings(`<nav [attr.aria-label]="'shell.nav' | t"></nav>`)).toStrictEqual([]);
		expect(templateFindings(`<input [placeholder]="'people.search' | t" />`)).toStrictEqual([]);
	});

	it('passes classes, URLs, route paths, ids and other technical attributes', () => {
		const html = `
			<a class="skip-link wg-btn" href="#main" routerLink="/einstellungen" [routerLink]="'/' + path" id="main" type="button" name="language" lang="de" target="_blank">{{ label }}</a>
			<img src="https://example.com/logo und mehr.svg" [alt]="logoAlt" />
			<wg-icon [name]="'home'" />
			@if (kind === 'primary') { <b [class]="'wg-btn--sm'">{{ x }}</b> }
		`;

		expect(templateFindings(html)).toStrictEqual([]);
	});

	it('fails loudly on a template that does not parse', () => {
		expect(() => templateFindings('<div></span>')).toThrow(/closing tag/u);
	});
});

describe('the detector: code', () => {
	it('flags a string with an umlaut or an ß', () => {
		expect(codeFindings(`const label = 'Übersicht';`)).toHaveLength(1);
		expect(codeFindings(`const x = "Straße";`)).toHaveLength(1);
		expect(codeFindings('const x = `Größe`;')).toHaveLength(1);
		expect(codeFindings(`const x = 'size';`.replace('size', 'Mäuse'))).toHaveLength(1);
	});

	it('flags two words with a German function word', () => {
		expect(codeFindings(`throw new Error('Name und Adresse fehlen');`)).toHaveLength(1);
		expect(codeFindings(`const x = 'Bitte warten';`)).toHaveLength(1);
		expect(codeFindings(`const x = 'Das ist falsch.';`)).toHaveLength(1);
		expect(codeFindings(`const x = 'Anmeldung mit Passkey';`)).toHaveLength(1);
	});

	it('reads a template literal as one text', () => {
		expect(codeFindings('const x = `Hallo ${name}, bitte warten`;')).toHaveLength(1);
		expect(codeFindings('const x = `${name} und ${other} fehlen`;')).toHaveLength(1);
		// Alone, `und` is one word: a limit of the rule, not a bug.
		expect(codeFindings('const x = `${name} und ${other}`;')).toStrictEqual([]);
		expect(codeFindings('const x = `/api/${id}/items`;')).toStrictEqual([]);
	});

	it('passes identifiers, keys, URLs, route paths and English text', () => {
		const source = `
			import { a } from '#/ui/Größe';
			export { b } from './ein-und-aus';
			const key = 'settings.language.legend';
			const url = 'https://example.com/ein/und/aus';
			const path = 'einstellungen';
			const css = 'wg-btn wg-btn--sm';
			const message = 'The invitation has expired';
			const plain = 'und';
			const einUndAus = 1;
			// Bitte nicht ändern: a comment is not text a person reads.
		`;

		expect(codeFindings(source)).toStrictEqual([]);
	});
});

describe('the detector: exemptions', () => {
	it.each([
		'packages/shared/src/i18n/messages/de/shell.ts',
		'apps/web/src/app/shell/shell.spec.ts',
		'apps/web/src/app/ui/icon.stories.ts',
		'apps/web/src/app/auth/testing/example-people.ts',
		'apps/api/src/cli/invite-first-admin.ts',
		'apps/api/src/config.ts',
	])('exempts %s', (path) => {
		expect(isExempt(path)).toBe(true);
	});

	it.each([
		'apps/web/src/app/shell/nav-items.ts',
		'packages/shared/src/i18n/translator.ts',
		'apps/api/src/mail/access-mails.ts',
		'apps/api/src/configure-app.ts',
	])('does not exempt %s', (path) => {
		expect(isExempt(path)).toBe(false);
	});
});

describe('literal text outside the catalog', () => {
	it('templates hold no literal text', async () => {
		const files = await scanned;

		expect(offenders(files, 'template', UNMIGRATED)).toStrictEqual([]);
	});

	it('code holds no German', async () => {
		const files = await scanned;

		expect(offenders(files, 'code', UNMIGRATED)).toStrictEqual([]);
	});

	it('scans the files it should', async () => {
		const files = await scanned;
		const paths = [...files.keys()];

		expect(paths).toStrictEqual(
			expect.arrayContaining([
				'apps/web/src/app/shell/shell.html',
				'apps/web/src/app/shell/nav-items.ts',
				'apps/api/src/mail/access-mails.ts',
				'packages/shared/src/roles.ts',
			]),
		);
		expect(paths).not.toContain('apps/api/src/config.ts');
		expect(paths).not.toContain('apps/web/src/app/ui/wordmark.html');
	});

	it('lists the unmigrated files sorted, without duplicates', () => {
		expect(UNMIGRATED).toStrictEqual([...new Set(UNMIGRATED)].toSorted(byPath));
	});

	it('every unmigrated file still holds literal text', async () => {
		const files = await scanned;

		expect(staleEntries(files, UNMIGRATED)).toStrictEqual([]);
	});
});
