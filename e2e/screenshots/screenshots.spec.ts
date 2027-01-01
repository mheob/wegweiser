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

/** The shots with a project come last in all languages: from then on the other pages show it too. */
const PASSES = [
	SHOTS.filter((shot) => shot.project === undefined),
	SHOTS.filter((shot) => shot.project !== undefined),
];

for (const shots of PASSES) {
	for (const language of LANGUAGES) {
		for (const shot of shots) {
			test.describe(`${language} ${shot.file}`, () => {
				test.use(shot.signedOut === true ? { storageState: SIGNED_OUT } : {});

				test('matches the checked-in image', async ({ baseURL, page }) => {
					await takeShot(page, shot, { baseURL, language });
				});
			});
		}
	}
}
