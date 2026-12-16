// The design-token rule for the app's own CSS: colors and sizes come from `design/tokens.css`
// (`var(--…)`), never from literals. rem and em stay allowed (they scale with the user's font size).
/** @type {import('stylelint').Config} */
export default {
	rules: {
		'color-named': 'never',
		'color-no-hex': true,
		'unit-disallowed-list': ['px'],
	},
};
