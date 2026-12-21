import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_PATHS, INTRODUCTION_VERSION, type SetIntroductionRequest } from '@wegweiser/shared';
import { firstValueFrom } from 'rxjs';

const NO_CONTENT = 204;

/** The introduction of the signed-in person on the server. */
@Injectable({ providedIn: 'root' })
class IntroductionApi {
	private readonly http = inject(HttpClient);

	/**
	 * Records that the signed-in person finished or skipped the current introduction.
	 *
	 * @returns `true` when the server answered 204; `false` for every failure (no connection, a
	 *   refusal, any other answer), so the caller never claims what the server does not hold.
	 */
	public async record(): Promise<boolean> {
		const body: SetIntroductionRequest = { version: INTRODUCTION_VERSION };
		try {
			const response = await firstValueFrom(
				this.http.put(API_PATHS.meIntroduction, body, { observe: 'response' }),
			);
			return response.status === NO_CONTENT;
		} catch {
			return false;
		}
	}
}

export { IntroductionApi };
