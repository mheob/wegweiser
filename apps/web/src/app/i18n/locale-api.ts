import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { API_PATHS, type Locale, type SetLocaleRequest } from '@wegweiser/shared';
import { firstValueFrom } from 'rxjs';

const NO_CONTENT = 204;

/** The language of the signed-in person on the server. */
@Injectable({ providedIn: 'root' })
class LocaleApi {
	private readonly http = inject(HttpClient);

	/**
	 * Saves the language of the signed-in person.
	 *
	 * @param locale - The language to keep.
	 * @returns `true` when the server answered 204; `false` for every failure (no connection, a
	 *   refusal, any other answer), so the caller never shows a language the server does not hold.
	 */
	public async save(locale: Locale): Promise<boolean> {
		const body: SetLocaleRequest = { locale };
		try {
			const response = await firstValueFrom(
				this.http.put(API_PATHS.meLocale, body, { observe: 'response' }),
			);
			return response.status === NO_CONTENT;
		} catch {
			return false;
		}
	}
}

export { LocaleApi };
