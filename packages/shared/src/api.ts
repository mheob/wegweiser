// `zod/mini` with named imports: the classic build does not tree-shake and would add about 400 kB to
// the web app's bundle.
import { email, enum as zodEnum, minLength, object, string, type infer as Infer } from 'zod/mini';

export const healthResponseSchema = object({
	db: zodEnum(['ok', 'error']),
	status: zodEnum(['ok', 'degraded']),
	version: string(),
});
export type HealthResponse = Infer<typeof healthResponseSchema>;

/** The identity of the WEG, shown in the shell and the footer. Not secret. */
export const identityResponseSchema = object({
	address: string().check(minLength(1)),
	contactEmail: email(),
});
export type IdentityResponse = Infer<typeof identityResponseSchema>;

/** The contact address alone, for the help pages that open without a session. */
export const contactResponseSchema = object({ contactEmail: email() });
export type ContactResponse = Infer<typeof contactResponseSchema>;

/** Every code a route can answer in `{ error: '<code>' }`. */
export const API_ERROR_CODES = [
	'invalid_request',
	'not_found',
	'request_failed',
	'internal_error',
	'unauthenticated',
	'setup_required',
	'forbidden',
	'email_taken',
	'last_admin',
	'self_deactivation',
	// The action does not fit the person's state: no reset for a deactivated person, no reactivation
	// for one who is not deactivated.
	'person_deactivated',
	'person_active',
	// Only a deactivated person's data can be deleted.
	'not_deactivated',
	'password_exists',
	// A new sign-in method needs a session from the last 24 hours, not an old (possibly stolen) one.
	'session_not_fresh',
	// An archived project takes no change but its restoring.
	'project_archived',
	// A project keeps at least one section.
	'last_section',
	// A section with tasks is deleted only with a section they move to.
	'section_not_empty',
	// A newly chosen person has no access to the project or is deactivated.
	'not_assignable',
	// No file storage is configured, so no file can be attached.
	'storage_off',
	// What arrived is not the file that was announced.
	'upload_failed',
	// The service provider was changed since the person opened it.
	'provider_changed',
	// A field of the project, or an option of the field, has this name already.
	'name_taken',
	// The project has as many fields, or the field as many options, as it may have.
	'limit_reached',
	// More tasks have a value now than the person confirmed to delete.
	'usage_changed',
	// A task or a maintenance entry names the service provider, so it cannot be deleted.
	'provider_in_use',
	// The maintenance entry was changed since the person opened it.
	'maintenance_changed',
	// An entry with a log is ended, not deleted.
	'maintenance_logged',
	// "Every week" and other rhythms cannot be switched into each other.
	'maintenance_rhythm_fixed',
	// The action does not fit the state of the date.
	'maintenance_date_closed',
	// The closing cannot be taken back: a later one exists, or the open date holds something already.
	'maintenance_not_reversible',
] as const;
export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

export const apiErrorSchema = object({ error: string() });
export type ApiError = Infer<typeof apiErrorSchema>;

export const API_PATHS = {
	acceptInvitation: '/api/auth/invitation/accept',
	accountPassword: '/api/account/password',
	attachments: '/api/attachments',
	auditPeople: '/api/audit/people',
	authOptions: '/api/auth-options',
	comments: '/api/comments',
	contact: '/api/contact',
	fieldOptions: '/api/field-options',
	fields: '/api/fields',
	health: '/api/health',
	identity: '/api/identity',
	jobs: '/api/jobs',
	maintenance: '/api/maintenance',
	me: '/api/me',
	meIntroduction: '/api/me/introduction',
	meLocale: '/api/me/locale',
	myTasks: '/api/my-tasks',
	notificationSettings: '/api/me/notification-settings',
	projects: '/api/projects',
	providers: '/api/providers',
	sections: '/api/sections',
	tasks: '/api/tasks',
	users: '/api/users',
} as const;
