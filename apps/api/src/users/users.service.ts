import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
	DEFAULT_LOCALE,
	type InvitationLinkResponse,
	type Locale,
	type Person,
	type PersonState,
	ROLES,
	type Role,
	inviteRequestSchema,
	isSetupComplete,
} from '@wegweiser/shared';

import {
	INVITATION_VALIDITY_DAYS,
	createInvitationToken,
	invitationLink,
} from '#/auth/invitation-token';
import { ApiCodeException } from '#/common/api-error';
import { CLOCK, type Clock } from '#/common/clock';
import { APP_CONFIG, type AppConfig } from '#/config';
import { type AuditSubject, appendAudit } from '#/db/audit';
import { DB, type Db } from '#/db/client';
import { createInvitationsRepository } from '#/db/invitations-repository';
import { notify } from '#/db/notifications';
import type { InvitationPurpose } from '#/db/schema';
import {
	type NewUser,
	type PersonRecord,
	type UserRecord,
	type UsersRepository,
	createUsersRepository,
	isEmailTaken,
} from '#/db/users-repository';
import { AccessMailer } from '#/mail/access-mailer';
import { NotificationDispatcher } from '#/notifications/notification-dispatcher';
import { FirstAdminRefusedError } from '#/users/first-admin-refused-error';

const DAY_MS = 86_400_000;

// The first admin is a member of the board as well (plan 1b, Task 6).
const FIRST_ADMIN_ROLES: readonly Role[] = ['admin', 'board'];

// German order, so that "Ä" sorts with "A" and case does not matter.
const BY_NAME = new Intl.Collator('de-DE');

/** A new link, before it is answered or mailed. */
interface NewLink {
	readonly link: string;
	readonly expiresAt: Readonly<Date>;
}

/** The link a change creates. */
interface LinkRequest {
	readonly userId: string;
	readonly purpose: InvitationPurpose;
	/** The admin, or `null` for the first admin, whom nobody invited. */
	readonly createdBy: string | null;
}

/** A new person as the invitation names them: the language is optional. */
type Invitee = Readonly<Omit<NewUser, 'locale'>> & { readonly locale?: Locale | undefined };

/** Whom a link is for, for the mail. */
interface Recipient {
	readonly name: string;
	readonly email: string;
	readonly locale: Locale;
}

/**
 * @param person - A person as the repository lists them.
 * @returns The state an admin sees.
 */
function stateOf(person: PersonRecord): PersonState {
	if (person.deactivatedAt !== null) return 'deactivated';
	return isSetupComplete(person.methods) ? 'active' : 'setup_open';
}

/**
 * @param person - A person as the repository lists them.
 * @returns The person as the people api answers them.
 */
function personOf(person: PersonRecord): Person {
	return {
		email: person.email,
		id: person.id,
		invitationExpiresAt: person.invitationExpiresAt?.toISOString() ?? null,
		locale: person.locale,
		name: person.name,
		roles: [...person.roles],
		state: stateOf(person),
	};
}

/**
 * @param person - The person, or `null`.
 * @returns The person.
 * @throws {ApiCodeException} 404 `not_found` without one.
 */
function found(person: UserRecord | null): UserRecord {
	if (person === null) throw new ApiCodeException(HttpStatus.NOT_FOUND, 'not_found');
	return person;
}

/**
 * @param roles - Roles in any order.
 * @returns Each of them once, in the order of `ROLES`.
 */
function inRoleOrder(roles: readonly Role[]): Role[] {
	return ROLES.filter((role) => roles.includes(role));
}

/**
 * @param userId - A person.
 * @returns The person as the subject of an entry in the history.
 */
function personSubject(userId: string): AuditSubject {
	return { id: userId, type: 'user' };
}

/**
 * Refuses a change that took the last active admin. Called after the change, inside the
 * transaction, so that the refusal rolls it back.
 *
 * @param users - The repository of the transaction.
 * @param before - The number of active admins before the change.
 * @throws {ApiCodeException} 409 `last_admin` when the change left no active admin.
 */
async function keepAnAdmin(users: UsersRepository, before: number): Promise<void> {
	if (before > 0 && (await users.countActiveAdmins()) === 0) {
		throw new ApiCodeException(HttpStatus.CONFLICT, 'last_admin');
	}
}

/**
 * Every change of a person or their roles. Each change runs in one transaction, which also writes its
 * entry in the audit history (`appendAudit`): both commit together or not at all.
 *
 * The rule that keeps an admin (`last_admin`) counts active admins: not deactivated and with their
 * setup complete, so that someone can still sign in and manage people. Every change of an existing
 * person (roles, reset, deactivation, reactivation, anonymization) first takes an advisory lock
 * (`lockAdminChanges`), then counts before and after the change (`keepAnAdmin`): no change, and no
 * two changes at once, can leave no active admin. Inviting a new person adds no active admin and
 * takes none.
 */
@Injectable()
export class UsersService {
	private readonly users: UsersRepository;

	// oxlint-disable-next-line max-params -- Nest injects them, nobody calls it
	public constructor(
		@Inject(DB) db: Db,
		@Inject(APP_CONFIG) private readonly config: AppConfig,
		@Inject(CLOCK) private readonly clock: Clock,
		@Inject(AccessMailer) private readonly accessMailer: AccessMailer,
		@Inject(NotificationDispatcher) private readonly dispatcher: NotificationDispatcher,
	) {
		this.users = createUsersRepository(db);
	}

	/** @returns Every person who is not anonymized, by name in German order. */
	public async list(): Promise<Person[]> {
		const people = await this.users.list();
		return people
			.toSorted((a, b) => BY_NAME.compare(a.name, b.name) || BY_NAME.compare(a.email, b.email))
			.map((person) => personOf(person));
	}

	/**
	 * Invites a new person.
	 *
	 * @param actorId - The admin who invites.
	 * @param input - The person, normalized by `inviteRequestSchema`; without a language they get
	 *   German.
	 * @returns The link.
	 * @throws {ApiCodeException} 409 `email_taken` when another person has the address.
	 */
	public async invite(actorId: string, input: Invitee): Promise<InvitationLinkResponse> {
		const person = { ...input, locale: input.locale ?? DEFAULT_LOCALE };
		const link = await this.createPerson(person, actorId);
		return this.deliver(person, link, 'invite');
	}

	/**
	 * Invites the first admin, with the roles Admin and Beirat. Nobody invited them, so the link has
	 * no creator.
	 *
	 * @param input - The person; the address in any case.
	 * @param input.name - The name.
	 * @param input.email - The e-mail address.
	 * @returns The link.
	 * @throws {FirstAdminRefusedError} When any person, even a deactivated one, may manage people,
	 *   or for an invalid name or address.
	 */
	public async inviteFirstAdmin(input: {
		readonly name: string;
		readonly email: string;
	}): Promise<InvitationLinkResponse> {
		const parsed = inviteRequestSchema.safeParse({ ...input, roles: FIRST_ADMIN_ROLES });
		if (!parsed.success) throw new FirstAdminRefusedError('Invalid name or e-mail address');
		const person = { ...parsed.data, locale: parsed.data.locale ?? DEFAULT_LOCALE };
		const link = await this.createPerson(person, null);
		return this.deliver(person, link, 'invite');
	}

	/**
	 * Replaces a person's roles. Roles apply at once: the session guard reads them on each request.
	 * The person hears about it. The same roles again change nothing and leave no entry in the
	 * history.
	 *
	 * @param actorId - The admin who changes them.
	 * @param userId - The person.
	 * @param roles - The new roles.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `last_admin` when it takes the admin role from
	 *   the last active admin.
	 */
	public async setRoles(actorId: string, userId: string, roles: readonly Role[]): Promise<void> {
		const notificationIds = await this.users.transaction(async (users, tx) => {
			await users.lockAdminChanges();
			const person = found(await users.findById(userId));
			const before = inRoleOrder(person.roles);
			const after = inRoleOrder(roles);
			if (before.join(',') === after.join(',')) return [];
			const admins = await users.countActiveAdmins();
			await users.replaceRoles(userId, after);
			await keepAnAdmin(users, admins);
			await appendAudit(tx, {
				action: 'user.roles_changed',
				actorId,
				data: { after, before },
				subject: personSubject(userId),
			});
			return notify(tx, {
				actorId,
				data: { roles: after },
				kind: 'roles.changed',
				now: this.clock.now(),
				recipients: [userId],
				subject: personSubject(userId),
			});
		});
		await this.dispatcher.sendNow(notificationIds);
	}

	/**
	 * Resets a person's access: removes every sign-in method and session, then creates a `reset`
	 * link, which revokes the person's other open links.
	 *
	 * @param actorId - The admin who resets.
	 * @param userId - The person.
	 * @returns The link.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `person_deactivated` for a deactivated person
	 *   (who could not use the link), 409 `last_admin` for the last active admin, themselves
	 *   included.
	 */
	public async resetAccess(actorId: string, userId: string): Promise<InvitationLinkResponse> {
		const [person, newLink] = await this.users.transaction(async (users, tx) => {
			await users.lockAdminChanges();
			const user = found(await users.findById(userId));
			if (user.deactivatedAt !== null) {
				throw new ApiCodeException(HttpStatus.CONFLICT, 'person_deactivated');
			}
			const before = await users.countActiveAdmins();
			// First: a link never goes to a person who still has a way to sign in.
			await users.clearSignInMethods(userId);
			await keepAnAdmin(users, before);
			await appendAudit(tx, {
				action: 'user.access_reset',
				actorId,
				data: {},
				subject: personSubject(userId),
			});
			return [
				user,
				await this.createLink(tx, { createdBy: actorId, purpose: 'reset', userId }),
			] as const;
		});
		return this.deliver(person, newLink, 'reset');
	}

	/**
	 * Deactivates a person: ends their sessions and revokes their open links. A deactivated person
	 * stays deactivated.
	 *
	 * @param actorId - The admin who deactivates.
	 * @param userId - The person.
	 * @throws {ApiCodeException} 409 `self_deactivation` for the admin themselves, 404 `not_found`,
	 *   409 `last_admin` for the last active admin.
	 */
	public async deactivate(actorId: string, userId: string): Promise<void> {
		if (actorId === userId) {
			throw new ApiCodeException(HttpStatus.CONFLICT, 'self_deactivation');
		}
		await this.users.transaction(async (users, tx) => {
			await users.lockAdminChanges();
			const person = found(await users.findById(userId));
			if (person.deactivatedAt !== null) return;
			const before = await users.countActiveAdmins();
			await users.setDeactivated(userId, this.clock.now());
			await users.deleteSessions(userId);
			await createInvitationsRepository(tx).revokeOpen(userId);
			await keepAnAdmin(users, before);
			await appendAudit(tx, {
				action: 'user.deactivated',
				actorId,
				data: {},
				subject: personSubject(userId),
			});
		});
	}

	/**
	 * Reactivates a deactivated person. Their old sign-in methods are removed, so they set up their
	 * access again with a new `invite` link.
	 *
	 * @param actorId - The admin who reactivates.
	 * @param userId - The person.
	 * @returns The link.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `person_active` for a person who is not
	 *   deactivated (whose methods it would remove), 409 `last_admin` as for every change.
	 */
	public async reactivate(actorId: string, userId: string): Promise<InvitationLinkResponse> {
		const [person, newLink] = await this.users.transaction(async (users, tx) => {
			await users.lockAdminChanges();
			const user = found(await users.findById(userId));
			if (user.deactivatedAt === null) {
				throw new ApiCodeException(HttpStatus.CONFLICT, 'person_active');
			}
			const before = await users.countActiveAdmins();
			await users.setDeactivated(userId, null);
			// Before the link: an invitation never goes to a person who still has a way to sign in.
			await users.clearSignInMethods(userId);
			await keepAnAdmin(users, before);
			await appendAudit(tx, {
				action: 'user.reactivated',
				actorId,
				data: {},
				subject: personSubject(userId),
			});
			return [
				user,
				await this.createLink(tx, { createdBy: actorId, purpose: 'invite', userId }),
			] as const;
		});
		return this.deliver(person, newLink, 'invite');
	}

	/**
	 * Deletes the personal data of a deactivated person, for good: name, address, roles, sign-in
	 * methods, sessions, links, settings and notifications. The history keeps its entries, which name
	 * nobody. From then on, the person is unknown.
	 *
	 * @param actorId - The admin who deletes it, or `null` for the retention job.
	 * @param userId - The person.
	 * @param reason - Why; the history shows it.
	 * @throws {ApiCodeException} 404 `not_found`, 409 `not_deactivated` for an active person.
	 */
	public async anonymize(actorId: string | null, userId: string, reason: string): Promise<void> {
		await this.users.transaction(async (users, tx) => {
			await users.lockAdminChanges();
			const person = found(await users.findById(userId));
			if (person.deactivatedAt === null) {
				throw new ApiCodeException(HttpStatus.CONFLICT, 'not_deactivated');
			}
			await users.anonymize(userId, this.clock.now());
			await appendAudit(tx, {
				action: 'user.anonymized',
				actorId,
				data: {},
				reason,
				subject: personSubject(userId),
			});
		});
	}

	/**
	 * Creates a person with roles and an `invite` link.
	 *
	 * @param person - The person, normalized.
	 * @param actorId - Who invites, or `null` for the first admin.
	 * @returns The link.
	 * @throws {ApiCodeException} 409 `email_taken`.
	 * @throws {FirstAdminRefusedError} For the first admin, when an admin exists.
	 */
	private async createPerson(person: Readonly<NewUser>, actorId: string | null): Promise<NewLink> {
		try {
			return await this.users.transaction(async (users, tx) => {
				if (actorId === null) {
					// Two runs of the command at once must not create two first admins.
					await users.lockAdminChanges();
					if (await users.hasAdmin()) throw new FirstAdminRefusedError('An admin already exists');
				}
				if (await users.emailExists(person.email)) {
					throw new ApiCodeException(HttpStatus.CONFLICT, 'email_taken');
				}
				const userId = await users.insertUser(person);
				await appendAudit(tx, {
					action: 'user.invited',
					actorId,
					data: { roles: inRoleOrder(person.roles) },
					subject: personSubject(userId),
				});
				return this.createLink(tx, { createdBy: actorId, purpose: 'invite', userId });
			});
		} catch (error) {
			// Inserted by another request after `emailExists` looked.
			if (isEmailTaken(error)) throw new ApiCodeException(HttpStatus.CONFLICT, 'email_taken');
			throw error;
		}
	}

	/**
	 * Creates a link that is valid for `INVITATION_VALIDITY_DAYS`. Only its hash is stored.
	 *
	 * @param tx - The transaction.
	 * @param request - The person, the purpose and the creator.
	 * @returns The link and when it expires.
	 */
	private async createLink(tx: Db, request: LinkRequest): Promise<NewLink> {
		const { token, tokenHash } = createInvitationToken();
		const expiresAt = new Date(Date.now() + INVITATION_VALIDITY_DAYS * DAY_MS);
		await createInvitationsRepository(tx).create({ ...request, expiresAt, tokenHash });
		return { expiresAt, link: invitationLink(this.config.appOrigin, token) };
	}

	/**
	 * Mails a committed link when mail is on, and answers it in any case, so that the admin can
	 * forward it.
	 *
	 * @param recipient - The person.
	 * @param newLink - The link.
	 * @param purpose - `invite` or `reset`.
	 * @returns The answer of the route.
	 */
	private async deliver(
		recipient: Recipient,
		newLink: NewLink,
		purpose: InvitationPurpose,
	): Promise<InvitationLinkResponse> {
		const { email, locale, name } = recipient;
		return {
			expiresAt: newLink.expiresAt.toISOString(),
			link: newLink.link,
			mailSent: await this.accessMailer.send(email, { ...newLink, locale, name, purpose }),
		};
	}
}
