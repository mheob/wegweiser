// zod/mini with named imports, as in `#/api`.
import {
	array,
	boolean,
	discriminatedUnion,
	enum as zodEnum,
	gte,
	int,
	iso,
	literal,
	lte,
	maxLength,
	nullable,
	number,
	object,
	optional,
	regex,
	strictObject,
	string,
	toLowerCase,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { personRefSchema } from '#/person-ref';
import {
	centsSchema,
	chosenDateSchema,
	countSchema,
	oneLine,
	optionalText,
	positionSchema,
	requiredLine,
	somethingToChange,
	withoutNull,
} from '#/schema-parts';

/** What a field of a project can hold. The type of a field never changes. */
const FIELD_TYPES = ['text', 'number', 'amount', 'date', 'choice', 'person', 'provider'] as const;
type FieldType = (typeof FIELD_TYPES)[number];

/** Per project. */
const MAX_FIELDS = 50;
/** Per field. */
const MAX_OPTIONS = 100;
/** The name of a field or an option. */
const MAX_FIELD_NAME = 100;
const MAX_FIELD_TEXT = 500;
/** 999,999,999.99 euros, for both signs: a credit note is negative. */
const MAX_CENTS = 99_999_999_999;
/** The most digits of a number before its decimals. */
const MAX_WHOLE_DIGITS = 12;
/** The most decimals of a number. */
const MAX_DECIMALS = 6;

// The last decimal is not 0, so one fewer comes before it.
const DECIMAL = new RegExp(
	String.raw`^(?!-0$)-?(?:0|[1-9]\d{0,${String(MAX_WHOLE_DIGITS - 1)}})(?:\.\d{0,${String(MAX_DECIMALS - 1)}}[1-9])?$`,
	'u',
);
/**
 * A number of a field, as text so that no digit is lost: up to `MAX_WHOLE_DIGITS` before and
 * `MAX_DECIMALS` after the point. Every number has exactly one form (no `007`, `1.50` or `-0`), so equal numbers
 * are equal texts.
 */
const decimalSchema = string().check(regex(DECIMAL));

const fieldTypeSchema = zodEnum(FIELD_TYPES);
const nameSchema = requiredLine(MAX_FIELD_NAME);

const createFieldSchema = strictObject({ name: nameSchema, type: fieldTypeSchema });
type CreateFieldRequest = Infer<typeof createFieldSchema>;

/** Changes a field or an option. Only what is sent changes; at least one. */
const updateFieldSchema = strictObject({
	index: optional(positionSchema),
	name: optional(nameSchema),
}).check(somethingToChange);
type UpdateFieldRequest = Infer<typeof updateFieldSchema>;

const createOptionSchema = strictObject({ name: nameSchema });
type CreateOptionRequest = Infer<typeof createOptionSchema>;

/** On how many tasks a field has a value; null when the person may not know it. */
const fieldUsedSchema = nullable(countSchema);

/** Deletes a field or an option. `used` is the number of tasks the person was told. */
const deleteUsedSchema = strictObject({ used: fieldUsedSchema });
type DeleteUsedRequest = Infer<typeof deleteUsedSchema>;

const projectFieldOptionSchema = object({ id: uuid(), name: string(), used: countSchema });
type ProjectFieldOption = Infer<typeof projectFieldOptionSchema>;

const projectFieldSchema = object({
	id: uuid(),
	name: string(),
	/** In their order; empty unless the type is `choice`. */
	options: array(projectFieldOptionSchema),
	type: fieldTypeSchema,
	used: fieldUsedSchema,
});
type ProjectField = Infer<typeof projectFieldSchema>;

/** The fields of a project in their order, for its settings. */
const projectFieldsResponseSchema = object({ fields: array(projectFieldSchema) });
type ProjectFieldsResponse = Infer<typeof projectFieldsResponseSchema>;

const textValueSchema = optionalText(
	string().check(maxLength(MAX_FIELD_TEXT), oneLine, withoutNull),
);
const numberValueSchema = nullable(decimalSchema);
const amountValueSchema = nullable(number().check(int(), gte(-MAX_CENTS), lte(MAX_CENTS)));
const dateValueSchema = nullable(chosenDateSchema);
/** The id of what is chosen. Lowercased, as the database writes ids. */
const chosenIdSchema = nullable(uuid().check(toLowerCase()));

/** Sets the value of a field on a task. Null empties it. */
const setFieldValueSchema = discriminatedUnion('type', [
	strictObject({ type: literal('text'), value: textValueSchema }),
	strictObject({ type: literal('number'), value: numberValueSchema }),
	strictObject({ type: literal('amount'), value: amountValueSchema }),
	strictObject({ type: literal('date'), value: dateValueSchema }),
	strictObject({ type: literal('choice'), value: chosenIdSchema }),
	strictObject({ type: literal('person'), value: chosenIdSchema }),
	strictObject({ type: literal('provider'), value: chosenIdSchema }),
]);
type SetFieldValueRequest = Infer<typeof setFieldValueSchema>;

/** The task and the field in the path of a value. Lowercased, as the database writes ids. */
const taskFieldParamSchema = object({
	fieldId: uuid().check(toLowerCase()),
	id: uuid().check(toLowerCase()),
});
type TaskFieldParam = Infer<typeof taskFieldParamSchema>;

const shownFieldShape = { id: uuid(), name: string() };
/** Without the write limit: what is stored is always readable. */
const shownTextSchema = string();
const shownAmountSchema = number().check(int());
const shownDateSchema = iso.date();
/** The id of one of the options. */
const shownChoiceSchema = uuid();
const shownOptionSchema = object({ id: uuid(), name: string() });
/** Never more than this: the contact details of a provider do not travel with a task. */
const shownProviderSchema = object({ archived: boolean(), company: string(), id: uuid() });

/** A field of the project with the value it has on one task, null for none. */
const taskFieldSchema = discriminatedUnion('type', [
	object({ ...shownFieldShape, type: literal('text'), value: nullable(shownTextSchema) }),
	object({ ...shownFieldShape, type: literal('number'), value: nullable(decimalSchema) }),
	object({ ...shownFieldShape, type: literal('amount'), value: nullable(shownAmountSchema) }),
	object({ ...shownFieldShape, type: literal('date'), value: nullable(shownDateSchema) }),
	object({
		...shownFieldShape,
		options: array(shownOptionSchema),
		type: literal('choice'),
		value: nullable(shownChoiceSchema),
	}),
	object({ ...shownFieldShape, type: literal('person'), value: nullable(personRefSchema) }),
	object({ ...shownFieldShape, type: literal('provider'), value: nullable(shownProviderSchema) }),
]);
type TaskField = Infer<typeof taskFieldSchema>;

/** A field of the project as its tasks are listed, sorted and filtered by it. */
const listFieldSchema = object({
	...shownFieldShape,
	/** In their order; empty unless the type is `choice`. */
	options: array(shownOptionSchema),
	type: fieldTypeSchema,
});
type ListField = Infer<typeof listFieldSchema>;

const listedValueShape = { field: uuid() };

/** The value a listed task has in a field of the project, named by its id. A field without one is left out. */
const listValueSchema = discriminatedUnion('type', [
	object({ ...listedValueShape, type: literal('text'), value: shownTextSchema }),
	object({ ...listedValueShape, type: literal('number'), value: decimalSchema }),
	object({ ...listedValueShape, type: literal('amount'), value: shownAmountSchema }),
	object({ ...listedValueShape, type: literal('date'), value: shownDateSchema }),
	object({ ...listedValueShape, type: literal('choice'), value: shownChoiceSchema }),
	object({ ...listedValueShape, type: literal('person'), value: personRefSchema }),
	object({ ...listedValueShape, type: literal('provider'), value: shownProviderSchema }),
]);
type ListValue = Infer<typeof listValueSchema>;

/** A change of an amount of a task, only for people with `amounts.read`. */
const amountChangeSchema = object({
	actor: personRefSchema,
	after: centsSchema,
	at: iso.datetime(),
	before: centsSchema,
	/** The name of the field, null once it is gone. */
	field: nullable(string()),
	id: string(),
});
type AmountChange = Infer<typeof amountChangeSchema>;

const providerNameSchema = object({ company: string(), id: uuid() });

/** The companies a provider field can be set to. */
const providerNamesResponseSchema = object({ providers: array(providerNameSchema) });
type ProviderNamesResponse = Infer<typeof providerNamesResponseSchema>;

export type {
	AmountChange,
	CreateFieldRequest,
	CreateOptionRequest,
	DeleteUsedRequest,
	FieldType,
	ListField,
	ListValue,
	ProjectField,
	ProjectFieldOption,
	ProjectFieldsResponse,
	ProviderNamesResponse,
	SetFieldValueRequest,
	TaskField,
	TaskFieldParam,
	UpdateFieldRequest,
};
export {
	amountChangeSchema,
	createFieldSchema,
	createOptionSchema,
	decimalSchema,
	deleteUsedSchema,
	FIELD_TYPES,
	listFieldSchema,
	listValueSchema,
	MAX_CENTS,
	MAX_DECIMALS,
	MAX_WHOLE_DIGITS,
	MAX_FIELD_NAME,
	MAX_FIELD_TEXT,
	MAX_FIELDS,
	MAX_OPTIONS,
	projectFieldsResponseSchema,
	providerNamesResponseSchema,
	setFieldValueSchema,
	shownProviderSchema,
	taskFieldParamSchema,
	taskFieldSchema,
	updateFieldSchema,
};
