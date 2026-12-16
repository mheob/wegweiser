// The design-token rule for the app's own CSS: colors and sizes come from `design/tokens.css`
// (`var(--…)`), never from literals. rem and em stay allowed (they scale with the user's font size).
/** @type {import('stylelint').Config} */
export default {
	rules: {
		'color-named': 'never',
		'color-no-hex': true,
		// px stays allowed in the width media features only: a breakpoint in rem would follow the user's font size
		// and disagree with the 960 px breakpoint of the design system.
		'unit-disallowed-list': [
			['px'],
			{ ignoreMediaFeatureNames: { px: ['min-width', 'max-width', 'width'] } },
		],
	},
};
