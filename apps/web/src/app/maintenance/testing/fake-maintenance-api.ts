/* oxlint-disable typescript/prefer-readonly-parameter-types -- stories build mutable doubles */
import { HttpErrorResponse } from '@angular/common/http';
import type { Provider as AngularProvider } from '@angular/core';
import { signal } from '@angular/core';
import type {
	CreatedResponse,
	ListedMaintenance,
	MaintenanceDetail,
	MaintenancePeopleResponse,
} from '@wegweiser/shared';

import type { ApiResult } from '#/api/api-result';
import { MaintenanceApi } from '#/maintenance/maintenance-api';
import { exampleMaintenance } from '#/maintenance/testing/example-maintenance';

/** How a load stands: on its way, or the status it failed with. */
type ListState = 'loading' | number;

const PEOPLE: MaintenancePeopleResponse['people'] = [
	{ id: '0b1f6c1e-3f3a-4f43-9a58-6f2f1d0a1a11', name: 'Erika Beispiel' },
	{ id: '5d2f6a0c-8a3e-4b6e-8f0a-2b1c9d7e4f22', name: 'Özlem Muster' },
];

/**
 * @param value - What the resource holds.
 * @param state - How its load stands; without it, the value is there.
 * @returns A resource as far as the page reads one.
 */
function resource(value: unknown, state?: ListState): object {
	return {
		error: (): Error | undefined =>
			typeof state === 'number' ? new HttpErrorResponse({ status: state }) : undefined,
		hasValue: (): boolean => state === undefined,
		isLoading: (): boolean => state === 'loading',
		reload: (): boolean => true,
		value: signal(value).asReadonly(),
	};
}

/**
 * @param entries - The entries the fake shows.
 * @param state - Leave it out for what is there.
 * @returns A provider that puts a fake in place of `MaintenanceApi`, for stories of the list.
 */
function provideMaintenance(
	entries: ListedMaintenance[] = exampleMaintenance(),
	state?: ListState,
): AngularProvider {
	return {
		provide: MaintenanceApi,
		useValue: {
			create: async (): Promise<ApiResult<CreatedResponse>> => {
				await Promise.resolve();
				return { ok: true, value: { id: '33333333-0000-4000-8000-000000000009' } };
			},
			entries: resource({ entries }, state),
			people: resource({ people: PEOPLE }),
			reload: (): boolean => true,
		},
	};
}

/** What a change of the fake answers: the entry after it, made from the one before. */
type Change = (entry: MaintenanceDetail) => MaintenanceDetail;

const CHANGES = [
	'addPast',
	'confirmWeeks',
	'correct',
	'done',
	'drop',
	'dropWeeks',
	'end',
	'moveDue',
	'reopen',
	'resetWeeks',
	'resume',
	'setAnnounced',
	'setAppointment',
	'setOutage',
	'setReport',
	'update',
] as const;
type ChangeName = (typeof CHANGES)[number];

/**
 * @param detail - The entry the fake starts with.
 * @param changes - What each change makes of it; one without leaves it as it is.
 * @param state - Leave it out for an entry that is there.
 * @returns A provider that puts a fake in place of `MaintenanceApi`, for stories of one entry.
 */
function provideMaintenanceEntry(
	detail: MaintenanceDetail,
	changes: Partial<Record<ChangeName, Change>> = {},
	state?: ListState,
): AngularProvider {
	return {
		provide: MaintenanceApi,
		useFactory: () => {
			const held = signal(detail);
			const change = (name: ChangeName) => async (): Promise<ApiResult<MaintenanceDetail>> => {
				await Promise.resolve();
				return { ok: true, value: (changes[name] ?? ((entry) => entry))(held()) };
			};
			return {
				...Object.fromEntries(CHANGES.map((name) => [name, change(name)])),
				entries: resource({ entries: [detail] }),
				entry: (): object => ({
					...resource(detail, state),
					set: (value: MaintenanceDetail): void => {
						held.set(value);
					},
					value: held.asReadonly(),
				}),
				latest: async (): Promise<ApiResult<MaintenanceDetail>> => {
					await Promise.resolve();
					return { ok: true, value: held() };
				},
				people: resource({ people: PEOPLE }),
				reload: (): boolean => true,
				remove: async (): Promise<ApiResult> => {
					await Promise.resolve();
					return { ok: true, value: undefined };
				},
			};
		},
	};
}

export { PEOPLE, provideMaintenance, provideMaintenanceEntry };
