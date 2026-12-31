// zod/mini with named imports, as in `#/api`.
import {
	array,
	email,
	extend,
	gte,
	int32,
	iso,
	maxLength,
	minLength,
	nullable,
	object,
	pipe,
	refine,
	strictObject,
	string,
	transform,
	trim,
	uuid,
	type infer as Infer,
	type ZodMiniType,
} from 'zod/mini';

import { addYears } from '#/add-years';
import { toE123 } from '#/phone';
import { withoutNull } from '#/tasks';

const MAX_COMPANY = 200;
const MAX_TRADE = 60;
const MAX_TRADES = 20;
const MAX_CONTACTS = 30;
/** The name and the function of a contact. */
const MAX_CONTACT_TEXT = 100;
const MAX_PHONE = 50;
const MAX_EMAIL = 254;
const MAX_ADDRESS = 500;
const MAX_NOTE = 2000;
/** How long the contacts, phone, e-mail, address and note of an archived provider are kept. */
const PROVIDER_CONTACT_YEARS = 3;

function comparable(name: string): string {
	return name.trim().normalize('NFC').toLowerCase();
}

/**
 * Whether two names of a company or a trade are the same: case, spaces around them and the Unicode
 * form of an umlaut do not count.
 *
 * @param a - A name.
 * @param b - Another name.
 * @returns Whether they are the same.
 */
function sameName(a: string, b: string): boolean {
	return comparable(a) === comparable(b);
}

/**
 * The one rule for the retention job and for the date a page shows.
 *
 * @param archivedAt - When a provider was archived.
 * @returns Until when its contacts, phone, e-mail, address and note are kept.
 */
function providerDetailsUntil(archivedAt: Readonly<Date>): Date {
	return addYears(archivedAt, PROVIDER_CONTACT_YEARS);
}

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

const roleSchema = optionalText(string().check(maxLength(MAX_CONTACT_TEXT), oneLine, withoutNull));
const phoneNumber = refine<string>(
	(value: string) => toE123(value) !== null,
	'must be a phone number with an international form',
);
const typedPhoneSchema = string().check(maxLength(MAX_PHONE), oneLine, phoneNumber);
const inE123 = transform((value: string | null) =>
	value === null ? null : (toE123(value) ?? value),
);
/** Whatever notation is typed, E.123 international comes out. */
const phoneSchema = pipe(optionalText(typedPhoneSchema), inE123);
/**
 * Zod's practical e-mail pattern, with letters of any script in the domain: people type
 * `info@müller.example`, not its punycode form. The part before the `@` stays ASCII.
 */
const EMAIL_PATTERN =
	/^(?:[\w'+-]+\.)*[\w'+-]*[\w+-]@(?:[\p{L}\p{N}][\p{L}\p{M}\p{N}-]*\.)+[\p{L}\p{M}]{2,}$/u;
const emailSchema = optionalText(email({ pattern: EMAIL_PATTERN }).check(maxLength(MAX_EMAIL)));
const addressSchema = optionalText(string().check(maxLength(MAX_ADDRESS), withoutNull));
const noteSchema = optionalText(string().check(maxLength(MAX_NOTE), withoutNull));

const distinctTrades = refine<string[]>(
	(trades: readonly string[]) =>
		new Set(trades.map((trade) => comparable(trade))).size === trades.length,
	'trades must not repeat',
);

const contactInputSchema = strictObject({
	email: emailSchema,
	name: requiredLine(MAX_CONTACT_TEXT),
	phone: phoneSchema,
	role: roleSchema,
});

/** A service provider as a person saves it, always as a whole. */
const providerInputSchema = strictObject({
	address: addressSchema,
	company: requiredLine(MAX_COMPANY),
	contacts: array(contactInputSchema).check(maxLength(MAX_CONTACTS)),
	email: emailSchema,
	note: noteSchema,
	phone: phoneSchema,
	trades: array(requiredLine(MAX_TRADE)).check(maxLength(MAX_TRADES), distinctTrades),
});
type ProviderInput = Infer<typeof providerInputSchema>;

/** The revision is the one the change is based on; an older one is refused. */
const updateProviderSchema = extend(providerInputSchema, { revision: int32().check(gte(1)) });
type UpdateProviderRequest = Infer<typeof updateProviderSchema>;

/** Without the write limits: what is stored is always readable. */
const providerContactSchema = object({
	email: nullable(string()),
	name: string(),
	phone: nullable(string()),
	/** What the person does at the company. */
	role: nullable(string()),
});
type ProviderContact = Infer<typeof providerContactSchema>;

const providerSchema = object({
	address: nullable(string()),
	/** Null while the provider is in use. */
	archivedAt: nullable(iso.datetime()),
	company: string(),
	contacts: array(providerContactSchema),
	email: nullable(string()),
	id: uuid(),
	note: nullable(string()),
	phone: nullable(string()),
	/** Goes up with every change. */
	revision: int32().check(gte(1)),
	trades: array(string()),
});
type Provider = Infer<typeof providerSchema>;

const providerListResponseSchema = object({ providers: array(providerSchema) });
type ProviderListResponse = Infer<typeof providerListResponseSchema>;

export type {
	Provider,
	ProviderContact,
	ProviderInput,
	ProviderListResponse,
	UpdateProviderRequest,
};
export {
	MAX_ADDRESS,
	MAX_COMPANY,
	MAX_CONTACT_TEXT,
	MAX_CONTACTS,
	MAX_EMAIL,
	MAX_NOTE,
	MAX_PHONE,
	MAX_TRADE,
	MAX_TRADES,
	PROVIDER_CONTACT_YEARS,
	providerDetailsUntil,
	providerInputSchema,
	providerListResponseSchema,
	providerSchema,
	sameName,
	updateProviderSchema,
};
