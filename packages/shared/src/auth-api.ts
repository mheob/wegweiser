// zod/mini with named imports, as in `#/api`.
import {
	array,
	boolean,
	email,
	enum as zodEnum,
	gte,
	int,
	iso,
	literal,
	maxLength,
	minLength,
	nullable,
	number,
	object,
	optional,
	pipe,
	refine,
	regex,
	string,
	toLowerCase,
	transform,
	trim,
	url,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { APP_PERMISSIONS, SSO_PROVIDERS } from '#/access';
import { localeSchema } from '#/i18n/locales';
import { roleSchema } from '#/roles';

const MAX_NAME_LENGTH = 100;
const MIN_REASON_LENGTH = 3;
const MAX_REASON_LENGTH = 200;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

const ssoProviderSchema = zodEnum(SSO_PROVIDERS);

/** At least one role, none twice. */
const rolesSchema = array(roleSchema).check(
	minLength(1),
	refine((roles) => new Set(roles).size === roles.length, 'roles must not repeat'),
);

const signInMethodsSchema = object({
	passkeys: number().check(gte(0)),
	password: boolean(),
	sso: array(ssoProviderSchema),
	totp: boolean(),
});

/**
 * The version of the introduction (the guided tour) a person finishes or skips. A person who
 * stored a lower one sees it again, so raise it only for a substantially changed introduction.
 */
export const INTRODUCTION_VERSION = 2;

/** Drops a permission it does not know: an app opened before an update survives a new one. */
const permissionsSchema = pipe(
	array(string()),
	// oxlint-disable-next-line typescript/prefer-readonly-parameter-types -- the schema hands over a mutable array
	transform((names: string[]) =>
		APP_PERMISSIONS.filter((permission) => names.includes(permission)),
	),
);

export const meResponseSchema = object({
	email: string(),
	id: uuid(),
	// The introduction version the person last finished or skipped; 0 until then.
	introductionVersion: number().check(int(), gte(0)),
	locale: localeSchema,
	methods: signInMethodsSchema,
	name: string(),
	permissions: permissionsSchema,
	roles: array(roleSchema),
	setupComplete: boolean(),
});
export type MeResponse = Infer<typeof meResponseSchema>;

export const authOptionsResponseSchema = object({ sso: array(ssoProviderSchema) });
export type AuthOptionsResponse = Infer<typeof authOptionsResponseSchema>;

export const inviteRequestSchema = object({
	// Normalization runs before the format check, so ' Erika@Example.org ' is accepted.
	email: string().check(trim(), toLowerCase(), email()),
	// Left out, the person gets German.
	locale: optional(localeSchema),
	name: string().check(trim(), minLength(1), maxLength(MAX_NAME_LENGTH)),
	roles: rolesSchema,
});
export type InviteRequest = Infer<typeof inviteRequestSchema>;

export const setRolesRequestSchema = object({ roles: rolesSchema });
export type SetRolesRequest = Infer<typeof setRolesRequestSchema>;

export const setLocaleRequestSchema = object({ locale: localeSchema });
export type SetLocaleRequest = Infer<typeof setLocaleRequestSchema>;

/** Only the current version is accepted: the route records what the person has just seen. */
export const setIntroductionRequestSchema = object({ version: literal(INTRODUCTION_VERSION) });
export type SetIntroductionRequest = Infer<typeof setIntroductionRequestSchema>;

/** Why a deactivated person's data is deleted. It stays in the history, so it should name nobody. */
export const anonymizeRequestSchema = object({
	reason: string().check(trim(), minLength(MIN_REASON_LENGTH), maxLength(MAX_REASON_LENGTH)),
});
export type AnonymizeRequest = Infer<typeof anonymizeRequestSchema>;

export const PERSON_STATES = ['active', 'setup_open', 'deactivated'] as const;
export type PersonState = (typeof PERSON_STATES)[number];

export const personSchema = object({
	email: string(),
	id: uuid(),
	invitationExpiresAt: nullable(iso.datetime()),
	locale: localeSchema,
	name: string(),
	roles: array(roleSchema),
	state: zodEnum(PERSON_STATES),
});
export type Person = Infer<typeof personSchema>;

export const personListResponseSchema = object({ people: array(personSchema) });
export type PersonListResponse = Infer<typeof personListResponseSchema>;

export const invitationLinkResponseSchema = object({
	expiresAt: iso.datetime(),
	link: url(),
	mailSent: boolean(),
});
export type InvitationLinkResponse = Infer<typeof invitationLinkResponseSchema>;

export const acceptInvitationRequestSchema = object({
	token: string().check(regex(/^[\w-]{43}$/u)),
});
export type AcceptInvitationRequest = Infer<typeof acceptInvitationRequestSchema>;

export const createPasswordRequestSchema = object({
	password: string().check(minLength(MIN_PASSWORD_LENGTH), maxLength(MAX_PASSWORD_LENGTH)),
});
export type CreatePasswordRequest = Infer<typeof createPasswordRequestSchema>;

export const userIdParamSchema = object({ id: uuid() });
export type UserIdParam = Infer<typeof userIdParamSchema>;

/**
 * How Better Auth locks the code step of the password sign-in after wrong codes of the authenticator
 * app. The API sets it (`apps/api/src/auth/auth.ts`), and the sign-in page names the minutes, so the
 * two cannot drift apart.
 */
export const SECOND_FACTOR_LOCKOUT = { maxFailedAttempts: 10, minutes: 15 } as const;
