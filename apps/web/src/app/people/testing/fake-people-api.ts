/* oxlint-disable typescript/prefer-readonly-parameter-types -- a story's doubles are mutable */
import type { InvitationLinkResponse, PersonListResponse, Role } from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { PeopleApi } from '#/people/people-api';

const OK: ApiResult = { ok: true, value: undefined };

/** The answers a story picks; a method without an answer succeeds. */
export interface PeopleAnswers {
	readonly anonymize?: ApiResult;
	readonly deactivate?: ApiResult;
	readonly invite?: ApiResult<InvitationLinkResponse>;
	readonly reactivate?: ApiResult<InvitationLinkResponse>;
	readonly reset?: ApiResult<InvitationLinkResponse>;
	readonly setRoles?: ApiResult;
}

/** An invitation link as a story shows it. */
export const EXAMPLE_LINK: InvitationLinkResponse = {
	expiresAt: '2027-01-08T10:00:00.000Z',
	link: 'https://beirat.example.org/einladung#EXAMPLE-TOKEN-NOT-A-SECRET',
	mailSent: false,
};

/**
 * A stand-in for `PeopleApi` in stories: no network. `received` holds the arguments of each call by
 * method name; `reloads` counts how often the page asked for the list again.
 */
export class FakePeopleApi {
	public readonly received: Record<string, unknown[]> = {};
	public reloads = 0;
	public readonly people = {
		error: (): undefined => undefined,
		hasValue: (): boolean => true,
		isLoading: (): boolean => false,
		reload: (): boolean => {
			this.reloads += 1;
			return true;
		},
		value: (): PersonListResponse => this.list,
	};

	public constructor(
		private readonly list: PersonListResponse,
		private readonly answers: PeopleAnswers = {},
	) {
		// Nothing else to set up: the double only holds the list and the answers.
	}

	private async scripted<T>(name: string, argument: unknown, answer: T): Promise<T> {
		await Promise.resolve();
		(this.received[name] ??= []).push(argument);
		return answer;
	}

	public async invite(input: unknown): Promise<ApiResult<InvitationLinkResponse>> {
		return this.scripted('invite', input, this.answers.invite ?? { ok: true, value: EXAMPLE_LINK });
	}

	public async setRoles(id: string, roles: readonly Role[]): Promise<ApiResult> {
		return this.scripted('setRoles', { id, roles }, this.answers.setRoles ?? OK);
	}

	public async reset(id: string): Promise<ApiResult<InvitationLinkResponse>> {
		return this.scripted('reset', id, this.answers.reset ?? { ok: true, value: EXAMPLE_LINK });
	}

	public async deactivate(id: string): Promise<ApiResult> {
		return this.scripted('deactivate', id, this.answers.deactivate ?? OK);
	}

	public async anonymize(id: string, reason: string): Promise<ApiResult> {
		return this.scripted('anonymize', { id, reason }, this.answers.anonymize ?? OK);
	}

	public async reactivate(id: string): Promise<ApiResult<InvitationLinkResponse>> {
		return this.scripted(
			'reactivate',
			id,
			this.answers.reactivate ?? { ok: true, value: EXAMPLE_LINK },
		);
	}
}

/**
 * A provider that makes a new double each time the page is created, so every render starts clean.
 *
 * @param list - The people the page shows.
 * @param answers - The answers of the changes.
 * @param onCreate - Called with each double, so the story can read what it received.
 * @returns The provider.
 */
export function providePeople(
	list: PersonListResponse,
	answers: PeopleAnswers,
	onCreate: (fake: FakePeopleApi) => void,
): { provide: typeof PeopleApi; useFactory: () => FakePeopleApi } {
	return {
		provide: PeopleApi,
		useFactory: () => {
			const fake = new FakePeopleApi(list, answers);
			onCreate(fake);
			return fake;
		},
	};
}
