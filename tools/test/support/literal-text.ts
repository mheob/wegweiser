/* oxlint-disable typescript/prefer-readonly-parameter-types -- the Angular compiler's syntax tree and the TypeScript API's nodes are mutable types */
import { glob, readFile } from 'node:fs/promises';

import {
	ASTWithSource,
	Interpolation,
	LiteralPrimitive,
	parseTemplate,
	TmplAstBoundAttribute as BoundAttribute,
	TmplAstBoundText as BoundText,
	TmplAstText as TextNode,
	TmplAstTextAttribute as TextAttribute,
	type AST,
} from '@angular/compiler';
import ts from 'typescript';

/*
 * The detector behind `tools/test/no-literal-text.test.ts`. Every text a person reads comes from
 * `packages/shared/src/i18n/messages/`, so neither a template nor a piece of code outside the
 * catalog may hold German.
 */

/** Static attributes (and bindings to them) whose value a person reads or hears. */
const TEXT_ATTRIBUTES: ReadonlySet<string> = new Set([
	'alt',
	'aria-description',
	'aria-label',
	'label',
	'placeholder',
	'title',
]);

/** Function words that mark a string as German. They are rare in English and in identifiers. */
const GERMAN_WORDS: ReadonlySet<string> = new Set([
	'bitte',
	'dem',
	'den',
	'ein',
	'eine',
	'für',
	'ist',
	'mit',
	'nicht',
	'oder',
	'und',
	'wird',
	'zum',
	'zur',
]);

/**
 * Property names that hold text a person reads. `message` is left out on purpose: the English
 * `message` of an API error body is an operator text, and `name` holds names people type.
 */
const TEXT_KEYS: ReadonlySet<string> = new Set([
	'caption',
	'description',
	'heading',
	'hint',
	'label',
	'placeholder',
	'summary',
	'text',
	'title',
]);

/** Capitalized strings that are machine values: the formal form of address (`du` or `Sie`). */
const MACHINE_VALUES: ReadonlySet<string> = new Set(['Sie']);

const UMLAUT = /[äöüÄÖÜß]/u;
const LETTER = /\p{L}/u;
const CAPITALIZED = /^\p{Lu}/u;
const CONSTANT = /^[\p{Lu}\d_]+$/u;
const EDGE_PUNCTUATION = /^\P{L}+|\P{L}+$/gu;

/**
 * Templates that hold letters without holding translatable text. The wordmark spells the product
 * name, "WEG" and "weiser" in two styles; a name is not translated.
 */
const TEMPLATE_EXEMPT: ReadonlySet<string> = new Set(['apps/web/src/app/ui/wordmark.html']);

/** Parts of the template tree that only describe where a node sits in the file. */
const POSITION_KEYS: ReadonlySet<string> = new Set([
	'endSourceSpan',
	'keySpan',
	'nameSpan',
	'sourceSpan',
	'span',
	'startSourceSpan',
	'valueSpan',
]);

/**
 * Whether a string is recognized as German: it has an umlaut or an ß, or it has at least two
 * words (pieces between spaces) and one of them is a German function word. A string without a
 * space, such as an identifier, a key (`settings.language.legend`), a URL or a route path, passes
 * unless it has an umlaut. German in one or two words without umlauts and without these function
 * words (`Abmelden`, `Zum Inhalt`) is not recognized.
 *
 * @param text - A string literal's value.
 * @returns True when the text looks German.
 */
function looksGerman(text: string): boolean {
	if (UMLAUT.test(text)) {
		return true;
	}
	const words = text.split(/\s+/u).filter(Boolean);
	if (words.length < 2) {
		return false;
	}
	return words.some((word) =>
		GERMAN_WORDS.has(word.replaceAll(EDGE_PUNCTUATION, '').toLowerCase()),
	);
}

/**
 * @param value - An array or an object of the template tree.
 * @returns What it holds: its items, or its properties but those that only say where it sits.
 */
function childrenOf(value: object): unknown[] {
	if (Array.isArray(value)) {
		return value;
	}
	return Object.entries(value)
		.filter(([key]) => !POSITION_KEYS.has(key))
		.map(([, child]: [string, unknown]) => child);
}

/**
 * Visits every object of a template tree, whatever its kind: elements, `ng-template`, control-flow
 * blocks, bindings and the expressions inside them.
 *
 * @param value - A node, an array or any other value of the tree.
 * @param visit - Called with every object.
 * @param seen - The objects visited already, so a shared node counts once.
 */
function walk(value: unknown, visit: (node: object) => void, seen = new WeakSet<object>()): void {
	if (typeof value !== 'object' || value === null || seen.has(value)) {
		return;
	}
	seen.add(value);
	if (!Array.isArray(value)) {
		visit(value);
	}
	for (const child of childrenOf(value)) {
		walk(child, visit, seen);
	}
}

/**
 * @param value - A binding's expression.
 * @returns The fixed parts around the interpolations in it that have a letter, joined; empty when
 *   it is no interpolation or none of its parts has a letter.
 */
function letteredParts(value: AST): string {
	const ast: unknown = value instanceof ASTWithSource ? value.ast : value;
	return ast instanceof Interpolation
		? ast.strings
				.filter((text) => LETTER.test(text))
				.map((text) => text.trim())
				.join(' … ')
		: '';
}

/**
 * @param node - An object of the template tree.
 * @returns The literal text it is, if it is a text, or a string with German in a binding.
 */
function textFinding(node: object): string | undefined {
	if (node instanceof TextNode) {
		return LETTER.test(node.value.trim()) ? `text "${node.value.trim()}"` : undefined;
	}
	if (node instanceof BoundText) {
		const parts = letteredParts(node.value);
		return parts ? `text "${parts}"` : undefined;
	}
	if (node instanceof LiteralPrimitive && typeof node.value === 'string') {
		return looksGerman(node.value) ? `binding "${node.value}"` : undefined;
	}
	return undefined;
}

/**
 * @param node - An object of the template tree.
 * @returns The literal text it is, if it is a static or interpolated attribute that a person reads.
 */
function attributeFinding(node: object): string | undefined {
	if (node instanceof TextAttribute) {
		const readable = TEXT_ATTRIBUTES.has(node.name.toLowerCase()) && LETTER.test(node.value);
		return readable ? `${node.name}="${node.value}"` : undefined;
	}
	if (node instanceof BoundAttribute && TEXT_ATTRIBUTES.has(node.name.toLowerCase())) {
		const parts = letteredParts(node.value);
		return parts ? `${node.name}="${parts}"` : undefined;
	}
	return undefined;
}

/**
 * @param html - A component template.
 * @returns The literal text in it: a text node, or the fixed parts around interpolations, with a
 *   letter; a static (or interpolated) `aria-label`, `title`, `alt` and the like with a letter; and
 *   a string with German in a binding. Interpolation-only text and punctuation pass.
 * @throws {Error} When the template does not parse, so a broken file never passes by being empty.
 */
function templateFindings(html: string): string[] {
	const { errors, nodes } = parseTemplate(html, 'template.html');
	if (errors !== null && errors.length > 0) {
		throw new Error(errors.map((error) => error.msg).join('; '));
	}
	const findings: string[] = [];
	walk(nodes, (node) => {
		const finding = textFinding(node) ?? attributeFinding(node);
		if (finding !== undefined) {
			findings.push(finding);
		}
	});
	return findings;
}

/**
 * @param node - A node of a TypeScript file.
 * @returns The text of a string or template literal. The pieces of a template around its
 *   substitutions read as one text: `Hallo ${name}, bitte warten`.
 */
function literalText(node: ts.Node): string | undefined {
	if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
		return node.text;
	}
	if (ts.isTemplateExpression(node)) {
		return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(' ');
	}
	return undefined;
}

/**
 * @param node - A node of a TypeScript file.
 * @returns True when the node is the value of an expression that only passes it on: a
 *   parenthesis, a cast or a branch of a condition. A fallback (`name ?? 'Error'`) is not followed:
 *   in the API it names a class for a log line.
 */
function passesValueOn(node: ts.Node): boolean {
	const parent = node.parent;
	if (
		ts.isParenthesizedExpression(parent) ||
		ts.isAsExpression(parent) ||
		ts.isSatisfiesExpression(parent) ||
		ts.isNonNullExpression(parent)
	) {
		return true;
	}
	return ts.isConditionalExpression(parent) && parent.condition !== node;
}

/**
 * @param literal - A string or template literal.
 * @returns True when the literal is where a person's text sits: the value of a property named
 *   like `label` or `title` (`TEXT_KEYS`), or what a function returns.
 */
function inHumanTextPosition(literal: ts.Node): boolean {
	let value = literal;
	while (passesValueOn(value)) {
		value = value.parent;
	}
	const parent = value.parent;
	if (ts.isPropertyAssignment(parent)) {
		const name = parent.name;
		return (
			parent.initializer === value &&
			(ts.isIdentifier(name) || ts.isStringLiteral(name)) &&
			TEXT_KEYS.has(name.text)
		);
	}
	return ts.isReturnStatement(parent) || (ts.isArrowFunction(parent) && parent.body === value);
}

/**
 * Whether a literal in a human-text position reads as text and not as a value: it starts with a
 * capital letter and is no constant (`INVALID_CODE`) and no machine value. Keys of the catalog
 * (`settings.language.legend`), enum values (`signed-in`, `property_management`) and CSS classes
 * are lowercase and pass.
 *
 * @param text - A literal's value.
 * @returns True when the text looks like something a person reads.
 */
function readsAsText(text: string): boolean {
	const trimmed = text.trimStart();
	return CAPITALIZED.test(trimmed) && !CONSTANT.test(trimmed) && !MACHINE_VALUES.has(trimmed);
}

/**
 * Two rules, because no single one catches German: (1) a literal that looks German by itself, see
 * `looksGerman`; (2) a capitalized literal in a human-text position, see `inHumanTextPosition`,
 * which finds `{ label: 'Aktiv' }` and `` return `Passkey vom ${day}` `` whatever the words are.
 * Imports and exports are skipped: a module specifier is a path.
 *
 * Limits of rule 2. Precision: an English or brand text in such a position is flagged too (a file
 * with only that needs an exemption); a capitalized word returned by a function that is no text is
 * flagged. Recall: text under another key (`name`, `message`, `header`), in a variable, a fallback
 * (`name ?? 'Unbekannt'`), an argument (`status.set('Gespeichert')`), a lowercase start, or built in
 * several steps passes rule 2, and
 * only rule 1 can find it.
 *
 * @param source - The text of a TypeScript file.
 * @returns The string and template literals in it that look German, or are text by their position.
 */
function codeFindings(source: string): string[] {
	const findings: string[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
			return;
		}
		const text = literalText(node);
		if (
			text !== undefined &&
			(looksGerman(text) || (readsAsText(text) && inHumanTextPosition(node)))
		) {
			findings.push(`"${text}"`);
		}
		ts.forEachChild(node, visit);
	};
	visit(ts.createSourceFile('file.ts', source, ts.ScriptTarget.Latest, true));
	return findings;
}

/**
 * The code that may hold German: the catalog itself, tests and stories (they state what a person
 * sees), test helpers, and operator tools (English, not translated). `apps/api/test`, `e2e` and the
 * `.storybook` folder are outside the scanned folders already.
 *
 * @param path - A repository-relative path with `/` separators.
 * @returns True when the file is exempt from the code check.
 */
function isExempt(path: string): boolean {
	return (
		path.startsWith('packages/shared/src/i18n/messages/') ||
		path.endsWith('.spec.ts') ||
		path.endsWith('.stories.ts') ||
		path.split('/').includes('testing') ||
		path.startsWith('apps/api/src/cli/') ||
		path === 'apps/api/src/config.ts'
	);
}

/**
 * @param a - A path.
 * @param b - Another path.
 * @returns The order of two paths by code unit, the same on every machine.
 */
function byPath(a: string, b: string): number {
	return Number(a > b) - Number(a < b);
}

/** What the guard found in one scanned file. */
interface Scanned {
	readonly findings: readonly string[];
	readonly kind: 'code' | 'template';
}

async function listFiles(root: string, pattern: string): Promise<string[]> {
	const paths: string[] = [];
	for await (const path of glob(pattern, { cwd: root })) {
		paths.push(path.replaceAll('\\', '/'));
	}
	return paths;
}

/**
 * Reads every template under `apps/web/src/app` and every `.ts` file under the `src` folder of an app
 * or of `packages/shared` that is not exempt.
 *
 * @param root - The repository root.
 * @returns The findings per repository-relative path, in path order.
 */
async function scan(root: string): Promise<ReadonlyMap<string, Scanned>> {
	const allTemplates = await listFiles(root, 'apps/web/src/app/**/*.html');
	const templates = allTemplates.filter((path) => !TEMPLATE_EXEMPT.has(path));
	const code = [
		...(await listFiles(root, 'apps/*/src/**/*.ts')),
		...(await listFiles(root, 'packages/shared/src/**/*.ts')),
	].filter((path) => !isExempt(path));
	const entries = await Promise.all([
		...templates.map(async (path): Promise<[string, Scanned]> => {
			const html = await readFile(`${root}${path}`, 'utf8');
			return [path, { findings: templateFindings(html), kind: 'template' }];
		}),
		...code.map(async (path): Promise<[string, Scanned]> => {
			const source = await readFile(`${root}${path}`, 'utf8');
			return [path, { findings: codeFindings(source), kind: 'code' }];
		}),
	]);
	return new Map(entries.toSorted(([a], [b]) => byPath(a, b)));
}

/**
 * @param files - The result of `scan`.
 * @param kind - Which files to look at.
 * @param unmigrated - The files that are allowed to hold literal text.
 * @returns A line per file of the kind that holds literal text and is not allowed to.
 */
function offenders(
	files: ReadonlyMap<string, Scanned>,
	kind: Scanned['kind'],
	unmigrated: readonly string[],
): string[] {
	return [...files]
		.filter(([path, file]) => file.kind === kind && !unmigrated.includes(path))
		.filter(([, file]) => file.findings.length > 0)
		.map(([path, file]) => `${path}: ${file.findings.slice(0, 3).join(', ')}`);
}

/**
 * @param files - The result of `scan`.
 * @param unmigrated - The files that are allowed to hold literal text.
 * @returns A line per allowed file that is not scanned (missing, exempt or outside the scanned
 *   folders) or that holds no literal text any more.
 */
function staleEntries(
	files: ReadonlyMap<string, Scanned>,
	unmigrated: readonly string[],
): string[] {
	return unmigrated.flatMap((path) => {
		const file = files.get(path);
		if (file === undefined) {
			return [`${path}: not a scanned file (missing, exempt or outside the scanned folders)`];
		}
		return file.findings.length === 0
			? [`${path}: holds no literal text any more, remove it from UNMIGRATED`]
			: [];
	});
}

export {
	byPath,
	codeFindings,
	isExempt,
	looksGerman,
	offenders,
	scan,
	staleEntries,
	templateFindings,
};
export type { Scanned };
