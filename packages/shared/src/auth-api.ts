// zod/mini with named imports, as in `#/api`.
import {
	array,
	boolean,
	email,
	enum as zodEnum,
	gte,
	iso,
	maxLength,
	minLength,
	nullable,
	number,
	object,
	optional,
	refine,
	regex,
	string,
	toLowerCase,
	trim,
	url,
	uuid,
	type infer as Infer,
} from 'zod/mini';

import { APP_PERMISSIONS, SSO_PROVIDERS } from '#/access';
import { localeSchema } from '#/i18n/locales';
import { roleSchema } from '#/roles';

const MAX_NAME_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_LENGTH = 128;

const ssoProviderSchema = zodEnum(SSO_PROVIDERS);
const formOfAddressSchema = zodEnum(['du', 'Sie']);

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

export const meResponseSchema = object({
	email: string(),
	formOfAddress: formOfAddressSchema,
	id: uuid(),
	locale: localeSchema,
	methods: signInMethodsSchema,
	name: string(),
	permissions: array(zodEnum(APP_PERMISSIONS)),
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
