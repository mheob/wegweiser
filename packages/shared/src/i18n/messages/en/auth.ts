import type { Messages } from '#/i18n/translator';

export const auth = {
	'auth.codeLabel': 'Code from the authenticator app',
	'auth.confirm': 'Confirm',
	'auth.continue': 'Continue',
	'auth.invitation.accept': 'Accept invitation',
	'auth.invitation.heading': 'Invitation',
	'auth.invitation.problem.incomplete':
		'This link is incomplete. Please open the whole link from the invitation.',
	'auth.invitation.problem.invalid':
		'This link has expired or has already been used. Please ask the admin for a new link.',
	'auth.invitation.problem.rateLimited': 'Too many attempts. Please try again in a minute.',
	'auth.invitation.problem.unknown':
		'The invitation could not be accepted. Please try again later.',
	'auth.invitation.welcome.heading': 'Welcome to WEGweiser',
	'auth.invitation.welcome.text':
		'This invitation sets up your access to WEGweiser. It takes about two minutes.',
	'auth.logoAlt': 'Logo of the WEG',
	'auth.password.hint':
		'For this you need an authenticator app on your phone, for example the one from Google or Microsoft.',
	'auth.password.label': 'Password',
	'auth.password.mismatch': 'The passwords do not match.',
	'auth.password.repeatLabel': 'Repeat password',
	'auth.password.resumeText':
		'The password is already saved. Only the authenticator app is missing.',
	'auth.password.tooShort': 'At least 12 characters.',
	'auth.problem.accountLocked': 'That did not work. Please try again later.',
	'auth.problem.cancelled': 'That did not work or was cancelled. Please try again.',
	'auth.problem.invalidCode': 'The code is incorrect. Please enter the current code from the app.',
	'auth.problem.invalidCredentials': 'The password is incorrect.',
	'auth.problem.invitationInvalid': 'That did not work. Please try again later.',
	'auth.problem.lastSignInMethod':
		'This is your last sign-in method. Please set up another one first.',
	'auth.problem.linkFailed':
		'The account could not be linked. Perhaps it is already linked to another WEGweiser access.',
	'auth.problem.passwordExists': 'A password is already saved.',
	'auth.problem.rateLimited': 'Too many attempts. Please try again in a minute.',
	'auth.problem.sessionNotFresh': 'For security, please sign out and sign in again first.',
	'auth.problem.signInExpired': 'That did not work. Please try again later.',
	'auth.problem.title': 'Error',
	'auth.problem.tooManyCodes': 'That did not work. Please try again later.',
	'auth.problem.unknown': 'That did not work. Please try again later.',
	'auth.qrAlt': 'QR code for the authenticator app',
	'auth.setup.done.heading': 'All done',
	'auth.setup.done.text': 'Your access has been set up.',
	'auth.setup.finishWithPassword':
		'Please finish the setup with a password and an authenticator app.',
	'auth.setup.heading': 'Set up access',
	'auth.setup.lead': 'How would you like to sign in from now on?',
	'auth.setup.passkey.button': 'Set up passkey',
	'auth.setup.passkey.heading': 'Passkey (recommended)',
	'auth.setup.passkey.text':
		'You sign in with your fingerprint, your face or the PIN of your device, so you do not need a password.',
	'auth.setup.passkey.unsupported': 'This device does not support passkeys.',
	'auth.setup.password.heading': 'Password and authenticator app',
	'auth.setup.second.heading': 'Set up a second sign-in method',
	'auth.setup.second.later': 'Later',
	'auth.setup.second.now': 'Set up now',
	'auth.setup.second.text':
		'With a second sign-in method, for example a passkey on another device, you can still sign in if a device is lost.',
	'auth.setup.sessionExpired':
		'This setup link has expired. Please ask the admin for a new invitation link.',
	'auth.setup.sso.heading': 'Google or Microsoft',
	'auth.setup.sso.text':
		'You sign in with your Google or Microsoft account. Its security then depends on that account: turn on two-step verification there.',
	'auth.signIn.back': 'Back',
	'auth.signIn.emailLabel': 'E-mail address',
	'auth.signIn.error.accountLocked':
		'Too many incorrect codes. Please try again in {minutes, plural, one {# minute} other {# minutes}}.',
	'auth.signIn.error.invalidCode':
		'The code is incorrect. Please enter the current code from the app.',
	'auth.signIn.error.invalidCredentials': 'The e-mail address or the password is incorrect.',
	'auth.signIn.error.passkey':
		'Signing in with the passkey did not work. Please try again or use e-mail and password.',
	'auth.signIn.error.rateLimited': 'Too many attempts. Please try again in a minute.',
	'auth.signIn.error.signInExpired':
		'The sign-in has expired. Please sign in again with e-mail address and password.',
	'auth.signIn.error.sso':
		'This account is not linked to any WEGweiser access. A Google or Microsoft account can only be used after the setup through the invitation link.',
	'auth.signIn.error.tooManyCodes':
		'Too many incorrect codes. Please sign in again with e-mail address and password.',
	'auth.signIn.error.unknown': 'Signing in did not work. Please try again later.',
	'auth.signIn.heading': 'Sign in',
	'auth.signIn.hint': 'Can no longer sign in? The admin will send a new invitation link.',
	'auth.signIn.or': 'or',
	'auth.signIn.passkey': 'Sign in with passkey',
	'auth.signIn.submit': 'Sign in',
	'auth.sso.link.google': 'Link Google account',
	'auth.sso.link.microsoft': 'Link Microsoft account',
	'auth.sso.provider.google': 'Google',
	'auth.sso.provider.microsoft': 'Microsoft',
	'auth.sso.signIn.google': 'Sign in with Google',
	'auth.sso.signIn.microsoft': 'Sign in with Microsoft',
	'auth.totp.intro': 'Scan the QR code with your authenticator app.',
	'auth.totp.manualSecret': 'Or enter this key manually:',
	'auth.totp.wait': 'One moment, please.',
} satisfies Partial<Messages>;
