import { GUIDES, LOCALES, type Locale } from '@wegweiser/shared';

import { takeShot } from '#screenshots/prepare';
import { SHOTS } from '#screenshots/shots';
import { expect, test } from '#support/fixtures';
import { SIGNED_OUT } from '#support/stack';

/** The languages the guides are shown in; the images are one folder per language. */
const LANGUAGES: readonly Locale[] = LOCALES;

const STEP_FILES = GUIDES.flatMap((guide) =>
	guide.steps.flatMap((step) => (step.screenshot === undefined ? [] : [step.screenshot])),
);

test('every step with a screenshot has a shot, and every shot has a step', () => {
	expect(SHOTS.map((shot) => shot.file).toSorted()).toStrictEqual([...STEP_FILES].toSorted());
});

for (const language of LANGUAGES) {
	test.describe(language, () => {
		for (const shot of SHOTS) {
			test.describe(shot.file, () => {
				test.use(shot.signedOut === true ? { storageState: SIGNED_OUT } : {});

				test('matches the checked-in image', async ({ baseURL, page }) => {
					await takeShot(page, shot, { baseURL, language });
				});
			});
		}
	});
}
