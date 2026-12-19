/* oxlint-disable no-template-curly-in-string -- the fixtures are TypeScript source with template literals */
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vite-plus/test';

import { codeFindings, isExempt, offenders, scan, templateFindings } from '#test/literal-text';

/*
 * Every text a person reads comes from the message catalog, so neither a template nor a piece of
 * code outside it may hold German. There is no allow-list: the only exempt files are the fixed
 * paths of `isExempt` and `TEMPLATE_EXEMPT`. The detector is in `support/literal-text.ts`; its own
 * tests come first.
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

	it('flags a capitalized string literal in a binding or an interpolation', () => {
		expect(templateFindings(`<span>{{ ok ? 'Fertig' : 'Offen' }}</span>`)).toHaveLength(2);
		expect(templateFindings(`<app-button [label]="'Speichern'" />`)).toHaveLength(1);
		expect(templateFindings(`<p [class.x]="a">{{ name ?? 'Unbekannt' }}</p>`)).toHaveLength(1);
		expect(templateFindings(`<p [attr.data-x]="'Aktiv'"></p>`)).toHaveLength(1);
	});

	it.each(['aria-valuetext', 'aria-roledescription', 'aria-placeholder'])(
		'flags a static %s',
		(attribute) => {
			expect(templateFindings(`<div ${attribute}="Seite eins" ></div>`)).toHaveLength(1);
		},
	);

	it('flags a static value that reads as text, not a machine value', () => {
		expect(templateFindings('<input type="submit" value="Senden" />')).toHaveLength(1);
		expect(templateFindings('<input value="Bitte warten" />')).toHaveLength(1);
	});

	it.each(['en', 'INVALID_CODE', 'signed-in'])('passes the machine value %s', (value) => {
		expect(templateFindings(`<input type="radio" value="${value}" />`)).toStrictEqual([]);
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

	it('passes keys and machine values in a binding', () => {
		expect(templateFindings(`<span>{{ ok ? 'shell.on' : 'shell.off' }}</span>`)).toStrictEqual([]);
	});

	it('passes classes, URLs, route paths, ids and other technical attributes', () => {
		const html = `
			<a class="skip-link wg-btn" href="#main" routerLink="/einstellungen" [routerLink]="'/' + path" id="main" type="button" name="language" lang="de" target="_blank">{{ label }}</a>
			<img src="https://example.com/logo und mehr.svg" [alt]="description" />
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

	it.each(['der', 'das', 'des', 'von', 'auf', 'im', 'sich', 'noch', 'nur', 'schon', 'sind'])(
		'flags two words with the function word %s',
		(word) => {
			expect(codeFindings(`const x = 'Name ${word} Adresse';`)).toHaveLength(1);
		},
	);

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

describe('the detector: human-text positions in code', () => {
	it('flags a capitalized literal that is the value of a label, title or similar', () => {
		expect(codeFindings(`const s = { icon: 'check', label: 'Aktiv' };`)).toHaveLength(1);
		expect(codeFindings(`const s = { title: 'Einrichtung offen' };`)).toHaveLength(1);
		expect(codeFindings(`const s = { 'label': 'Deaktiviert' };`)).toHaveLength(1);
		expect(codeFindings('const s = { label: `Einladung offen bis ${date}` };')).toHaveLength(1);
	});

	it.each([
		'label',
		'title',
		'text',
		'heading',
		'placeholder',
		'hint',
		'caption',
		'summary',
		'description',
	])('flags a capitalized literal under the key %s', (key) => {
		expect(codeFindings(`const s = { ${key}: 'Offen' };`)).toHaveLength(1);
	});

	it('flags it in the branches of a condition and behind a cast', () => {
		expect(codeFindings(`const s = { label: open ? 'Offen' : 'Zu' };`)).toHaveLength(2);
		expect(codeFindings(`const s = { label: ('Aktiv' as const) };`)).toHaveLength(1);
	});

	it('flags a capitalized literal that a function returns', () => {
		expect(
			codeFindings('function name(d: Date) { return `Passkey vom ${format(d)}`; }'),
		).toHaveLength(1);
		expect(codeFindings(`const f = () => 'Aktiv';`)).toHaveLength(1);
		expect(codeFindings(`function f() { return 'Erledigt'; }`)).toHaveLength(1);
	});

	it('passes lowercase machine values, enum values, catalog keys and constants', () => {
		const source = `
			const a = { label: 'settings.language.legend', title: 'shell.title' };
			const b = { state: 'active', kind: 'signed-in', role: 'property_management' };
			const c = { label: 'active', title: 'signed-in' };
			const d = { label: 'INVALID_CODE', text: 'MAX_BODY_BYTES' };
			function e() { return 'property_management'; }
			function f() { return 'INVALID_CODE'; }
			const h = { label: undefined, title: name, text: \`\${a}\`, description: 42 };
		`;

		expect(codeFindings(source)).toStrictEqual([]);
	});

	it('flags Sie, which is no machine value', () => {
		expect(templateFindings('<input type="radio" value="Sie" />')).toHaveLength(1);
		expect(codeFindings(`function g() { return 'Sie'; }`)).toHaveLength(1);
	});

	it('flags a formal address in any position', () => {
		expect(codeFindings(`const greeting = isBoard ? 'Hallo' : 'Guten Tag';`)).toHaveLength(1);
		expect(codeFindings('const m = t(`${isBoard ? "Hallo" : "Guten Tag"}`);')).toHaveLength(1);
		expect(codeFindings(`const hint = 'Klicken Sie hier';`)).toHaveLength(1);
		expect(codeFindings(`const form = ['du', 'Sie'];`)).toHaveLength(1);
	});

	it('passes a capitalized string that is not in a human-text position', () => {
		const source = `
			const logger = new Logger('Database');
			const zone = { timeZone: 'Europe/Berlin' };
			response.append('Set-Cookie', cookie);
			const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
			const names = { appName: 'WEGweiser', issuer: 'WEGweiser' };
			const x = 'Aktiv';
		`;

		expect(codeFindings(source)).toStrictEqual([]);
	});

	it('leaves the English message of an API error alone', () => {
		expect(
			codeFindings(`const e = { code: 'PAYLOAD_TOO_LARGE', message: 'Payload Too Large' };`),
		).toStrictEqual([]);
		// A fallback is not followed: in the API `?? 'Error'` names a class for a log line.
		expect(codeFindings(`function f() { return name ?? 'Error'; }`)).toStrictEqual([]);
	});
});

describe('the guard: offenders', () => {
	const files = new Map([
		['a/clean.ts', { findings: [], kind: 'code' as const }],
		['a/german.ts', { findings: ['"Aktiv"'], kind: 'code' as const }],
		['a/page.html', { findings: ['text "Hallo"'], kind: 'template' as const }],
		['a/long.ts', { findings: ['"a"', '"b"', '"c"', '"d"'], kind: 'code' as const }],
	]);

	it('reports a file that holds literal text, by kind', () => {
		expect(offenders(files, 'template')).toStrictEqual(['a/page.html: text "Hallo"']);
		expect(offenders(files, 'code')).toContain('a/german.ts: "Aktiv"');
		expect(offenders(files, 'code')).not.toContain('a/clean.ts');
	});

	it('names the first three findings of a file', () => {
		expect(offenders(files, 'code')).toContain('a/long.ts: "a", "b", "c"');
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

		expect(offenders(files, 'template')).toStrictEqual([]);
	});

	it('code holds no German', async () => {
		const files = await scanned;

		expect(offenders(files, 'code')).toStrictEqual([]);
	});

	it('scans the files it should', async () => {
		const files = await scanned;
		const paths = [...files.keys()];

		expect(paths).toStrictEqual(
			expect.arrayContaining([
				'apps/web/src/app/shell/shell.html',
				'apps/web/src/app/shell/nav-items.ts',
				'apps/web/src/app/people/people-page.html',
				'apps/web/src/app/people/person-status.ts',
				'apps/api/src/mail/access-mails.ts',
				'packages/shared/src/roles.ts',
			]),
		);
		expect(paths).not.toContain('apps/api/src/config.ts');
		expect(paths).not.toContain('apps/api/src/cli/invite-first-admin.ts');
		expect(paths).not.toContain('apps/web/src/app/ui/wordmark.html');
	});
});
