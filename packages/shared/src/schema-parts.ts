// zod/mini with named imports, as in `#/api`.
import {
	gte,
	int,
	iso,
	maxLength,
	minLength,
	nullable,
	number,
	pipe,
	refine,
	string,
	transform,
	trim,
	type ZodMiniType,
} from 'zod/mini';

// What the schemas of several modules are built from. It imports none of them, so that tasks can
// hold fields while both use these parts. Not part of the package's entry point.

const countSchema = number().check(int(), gte(0));

/** An amount in cents, null for none. Without the write limit: what is stored is always readable. */
const centsSchema = nullable(number().check(int()));

/** A place in a list, counted from 0. */
const positionSchema = number().check(int(), gte(0));

const somethingToChange = refine<object>(
	(changes: Readonly<object>) => Object.keys(changes).length > 0,
	'nothing to change',
);

// Postgres text cannot hold the null character.
const withoutNull = refine<string>(
	(value: string) => !value.includes('\u0000'),
	'must not contain a null character',
);

const oneLine = refine<string>(
	(value: string) => !/[\n\r\u2028\u2029]/u.test(value),
	'must not contain a line break',
);

/**
 * @param max - The most characters.
 * @returns The schema of a required text on one line, trimmed.
 */
function requiredLine(max: number): ZodMiniType<string> {
	return string().check(trim(), minLength(1), maxLength(max), oneLine, withoutNull);
}

const trimmedSchema = string().check(trim());
const blankToNull = transform((value: string | null) => (value === '' ? null : value));

/**
 * @param text - The checks of the text, once it is trimmed.
 * @returns The schema of an optional text: trimmed, and null when nothing is left.
 */
// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- a schema is a mutable type
function optionalText(text: ZodMiniType<string, string>): ZodMiniType<string | null> {
	return pipe(pipe(nullable(trimmedSchema), blankToNull), nullable(text));
}

// Postgres has no year 0, which ISO 8601 allows.
const afterYearZero = refine<string>(
	(date: string) => !date.startsWith('0000'),
	'year out of range',
);
/** A date a person chooses. */
const chosenDateSchema = iso.date().check(afterYearZero);

function areDistinct(values: readonly string[]): boolean {
	return new Set(values).size === values.length;
}

/** For a list of chosen ids. */
const distinctIds = refine<string[]>(areDistinct, 'must not repeat');

export {
	areDistinct,
	centsSchema,
	chosenDateSchema,
	countSchema,
	distinctIds,
	oneLine,
	optionalText,
	positionSchema,
	requiredLine,
	somethingToChange,
	withoutNull,
};
