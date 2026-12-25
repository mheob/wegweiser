import type { Messages } from '#/i18n/translator';

export const help = {
	'help.contact.heading': 'Contact for problems',
	'help.contact.link': 'Write to {email}',
	'help.contact.text':
		'If you get stuck, write to us. Tell us which page you are on and what you have already tried.',
	'help.contact.unavailable':
		'The contact address could not be loaded. Please ask someone from the advisory board.',
	'help.contact.warning':
		'Never give anyone your password, a code from the authenticator app or a link from an invitation, not even us.',
	'help.glossary.authenticator.term': 'Authenticator app',
	'help.glossary.authenticator.text':
		'An app on your phone that shows a new six-digit code every 30 seconds. The code proves that it is you.',
	'help.glossary.board.term': 'Advisory board (Beirat)',
	'help.glossary.board.text':
		'The Verwaltungsbeirat. It supports and checks the property management and represents the owners towards it.',
	'help.glossary.deletedPerson.term': 'Deleted person',
	'help.glossary.deletedPerson.text':
		'The name the history shows for a person whose personal data has been deleted. Who it was can no longer be looked up in WEGweiser.',
	'help.glossary.history.term': 'Rights history',
	'help.glossary.history.text':
		'A list of all invitations and changes to roles and access. It shows who changed what and when, and nobody can change it afterwards.',
	'help.glossary.passkey.term': 'Passkey',
	'help.glossary.passkey.text':
		'A way to sign in without a password. You confirm on your device with your fingerprint, your face or the PIN of the device.',
	'help.glossary.propertyManagement.term': 'Property management (HV)',
	'help.glossary.propertyManagement.text':
		'The company that manages the building for the owners, for example pays invoices and prepares meetings.',
	'help.glossary.weg.term': 'WEG',
	'help.glossary.weg.text':
		'The Wohnungseigentümergemeinschaft, the community of everyone who owns a flat in the building.',
	'help.guide.adminDeleteData.lead':
		'When a person is no longer involved, you delete their personal data.',
	'help.guide.adminDeleteData.step1.text':
		'Open "People". If the person is still active, choose "Deactivate" first.',
	'help.guide.adminDeleteData.step2.text':
		'Choose "Delete personal data" next to the deactivated person.',
	'help.guide.adminDeleteData.step3.text':
		'Enter the reason, for example "Deletion request of 3 February 2027". It will be in the history, so do not write any names into it.',
	'help.guide.adminDeleteData.step4.text':
		'Choose "Delete for good". This cannot be undone. Anyone who has been deactivated for 3 years is deleted automatically.',
	'help.guide.adminDeleteData.title': 'Delete personal data',
	'help.guide.adminHistory.lead':
		'The history shows who invited whom and who changed roles or access.',
	'help.guide.adminHistory.step1.text':
		'Open "People" in the navigation and choose "Rights history".',
	'help.guide.adminHistory.step2.alt':
		'The "Rights history" page with a table: time, who, what, whom it is about and the reason.',
	'help.guide.adminHistory.step2.text':
		'The newest entry is at the top. "WEGweiser (automatic)" is shown where the app itself changed something.',
	'help.guide.adminHistory.step3.text':
		'Choose "Load older entries" to go further back. When there is nothing older, the button is not there.',
	'help.guide.adminHistory.title': 'View the rights history',
	'help.guide.adminInvite.lead': 'How to invite a person and hand over the link.',
	'help.guide.adminInvite.step1.alt': 'The "People" page with the button "Invite person".',
	'help.guide.adminInvite.step1.text':
		'Open "People" in the navigation and choose "Invite person".',
	'help.guide.adminInvite.step2.text':
		'Enter the name and e-mail address, pick at least one role and choose "Invite".',
	'help.guide.adminInvite.step3.text':
		'A link for the person appears. It works only once and is valid for 7 days. Choose "Copy link".',
	'help.guide.adminInvite.step4.text':
		'Give the link only to the invited person, in a way only they read. If WEGweiser has already sent the link by e-mail, the page says so. Then you do not need to pass anything on.',
	'help.guide.adminInvite.title': 'Invite a person',
	'help.guide.adminResetAccess.lead': 'When someone can no longer get in, you reset their access.',
	'help.guide.adminResetAccess.step1.text':
		'Open "People" and choose "Reset access" next to the person.',
	'help.guide.adminResetAccess.step2.text':
		'Read the note and confirm with "Reset". All the person’s ways to sign in are removed and all their devices are signed out.',
	'help.guide.adminResetAccess.step3.text':
		'Give the person the new link, as with an invitation only to them. It is valid for 7 days and works only once.',
	'help.guide.adminResetAccess.title': 'Reset an access',
	'help.guide.settingsAppearance.lead':
		'You adjust the appearance and the text size for your device.',
	'help.guide.settingsAppearance.step1.text':
		'Open "Settings" in the navigation or choose your profile in the top bar.',
	'help.guide.settingsAppearance.step2.alt':
		'The settings with the choices for appearance and text size.',
	'help.guide.settingsAppearance.step2.text':
		'Under "Appearance" choose "Light", "Dark" or "Like the system".',
	'help.guide.settingsAppearance.step3.text':
		'Under "Text size" choose "Large" if you want to read bigger text. The settings apply to this device only.',
	'help.guide.settingsAppearance.title': 'Change appearance and text size',
	'help.guide.settingsLanguage.lead': 'WEGweiser is available in German and in English.',
	'help.guide.settingsLanguage.step1.text': 'Open "Settings" in the navigation.',
	'help.guide.settingsLanguage.step2.alt': 'The settings with the choice of language.',
	'help.guide.settingsLanguage.step2.text':
		'Under "Language" choose the language you want. It is saved in your account and applies on every device.',
	'help.guide.settingsLanguage.title': 'Change the language',
	'help.guide.settingsNotifications.lead':
		'You decide whether and how often WEGweiser sends you e-mails about what is new.',
	'help.guide.settingsNotifications.step1.text':
		'Open "Settings" and go to "Notifications by e-mail".',
	'help.guide.settingsNotifications.step2.text':
		'Choose "At once", "Once a day at 7 a.m." or "Off". The summary only comes when there is something new.',
	'help.guide.settingsNotifications.step3.text':
		'When it says "Saved.", the setting applies on all your devices. Invitations and new access links always come by e-mail.',
	'help.guide.settingsNotifications.title': 'Set up notifications by e-mail',
	'help.guide.settingsSecurity.lead':
		'With more than one way to sign in you can still get in when a device is lost.',
	'help.guide.settingsSecurity.step1.text': 'Open "Settings" and choose "Sign-in and security".',
	'help.guide.settingsSecurity.step2.alt':
		'The "Sign-in and security" page with the "Passkeys" section and the button "Add passkey".',
	'help.guide.settingsSecurity.step2.text':
		'Under "Passkeys" choose "Add passkey" and confirm on your device. You can do this on a second device too.',
	'help.guide.settingsSecurity.step3.text':
		'Under "Password and authenticator app" choose "Set up", pick a password of at least 12 characters and scan the QR code with the app.',
	'help.guide.settingsSecurity.step4.text':
		'Under "Signed-in devices" you sign out all other devices, for example when a phone is lost.',
	'help.guide.settingsSecurity.title': 'Set up more ways to sign in',
	'help.guide.signInAuthenticator.lead':
		'You sign in with your e-mail address, your password and a code from the authenticator app.',
	'help.guide.signInAuthenticator.step1.text':
		'On the sign-in page enter your e-mail address and choose "Continue".',
	'help.guide.signInAuthenticator.step2.text': 'Enter your password and choose "Sign in".',
	'help.guide.signInAuthenticator.step3.text':
		'Open the authenticator app on your phone and find the entry for WEGweiser.',
	'help.guide.signInAuthenticator.step4.text':
		'Enter the current six-digit code and choose "Confirm". If the code has expired, wait for the next one.',
	'help.guide.signInAuthenticator.title': 'Sign in with a password and an authenticator app',
	'help.guide.signInLockedOut.lead': 'The link has expired or you no longer have your device?',
	'help.guide.signInLockedOut.step1.text':
		'An invitation link works only once and is valid for 7 days. After that it no longer opens a setup.',
	'help.guide.signInLockedOut.step2.text':
		'If a device is lost, try another way to sign in that you set up: a passkey on another device, or a password with an authenticator app.',
	'help.guide.signInLockedOut.step3.text':
		'If nothing works any more, ask the admin to reset your access. You then get a new link.',
	'help.guide.signInLockedOut.step4.text':
		'Write to the advisory board if you cannot reach the admin. The address is at the bottom of this page.',
	'help.guide.signInLockedOut.title': 'I can no longer get in',
	'help.guide.signInPasskey.lead': 'With a passkey you do not need a password.',
	'help.guide.signInPasskey.step1.text': 'Open the WEGweiser sign-in page.',
	'help.guide.signInPasskey.step2.alt':
		'The WEGweiser sign-in page with the button "Sign in with passkey".',
	'help.guide.signInPasskey.step2.text': 'Choose "Sign in with passkey".',
	'help.guide.signInPasskey.step3.text':
		'Confirm on your device with your fingerprint, your face or your PIN. Then you are signed in.',
	'help.guide.signInPasskey.title': 'Sign in with a passkey',
	'help.guide.signInSso.lead':
		'If your access is linked to a Google or Microsoft account, you sign in with it.',
	'help.guide.signInSso.step1.text':
		'Open the sign-in page. You see "Sign in with Google" or "Sign in with Microsoft" when WEGweiser is set up for it.',
	'help.guide.signInSso.step2.text':
		'Choose the provider your access is linked to and sign in there.',
	'help.guide.signInSso.step3.text':
		'If WEGweiser says that the account is linked to no access, set up the access through the invitation link first and link the account in the settings.',
	'help.guide.signInSso.title': 'Sign in with Google or Microsoft',
	'help.hint.authenticatorCode.label': 'What is the code with six digits?',
	'help.hint.authenticatorCode.text':
		'The authenticator app on your phone shows a code with six digits. It changes every 30 seconds. Enter the code that is shown right now.',
	'help.hint.close': 'Close hint',
	'help.hint.guideLink': 'More in the help',
	'help.hint.history.label': 'Why can entries not be changed?',
	'help.hint.history.text':
		'The history should still show later on who changed what. That is why nobody can change or delete it, not even an admin.',
	'help.hint.notifications.label': 'What does WEGweiser notify me about?',
	'help.hint.notifications.text':
		'At the moment you get a notification when someone changes your roles.',
	'help.hint.passkey.label': 'What is a passkey?',
	'help.hint.passkey.text':
		'A passkey replaces the password. You confirm the sign-in on your device with your fingerprint, your face or the device PIN.',
	'help.hint.peopleInvite.label': 'How do I invite a person?',
	'help.hint.peopleInvite.text':
		'You invite a person with a name, an e-mail address and a role. They get a link that works only once and is valid for 7 days. Give it only to the person it is for.',
	'help.hint.securityAccess.label': 'Why do I need a second way in?',
	'help.hint.securityAccess.text':
		'With a second way to sign in you still get in when you lose a device. For example, set up another passkey or an authenticator app.',
	'help.nav.link': 'Help',
	'help.nav.signInLink': 'Help with signing in',
	'help.overview.glossaryLink': 'Terms explained',
	'help.overview.guideCount': '{count, plural, one {# guide} other {# guides}}',
	'help.overview.heading': 'Help',
	'help.overview.lead': 'Guides for everything you can do in WEGweiser.',
	'help.overview.leadSignedOut': 'Guides for signing in. They work without signing in.',
	'help.page.back': 'Back to help',
	'help.page.glossary': 'Terms in this guide',
	'help.page.overline': 'Help',
	'help.page.related': 'More guides',
	'help.page.steps': 'Steps',
	'help.page.termsHeading': 'Terms',
	'help.page.termsLead': 'Explained in short: words you meet in WEGweiser.',
	'help.title.glossary': 'Terms – WEGweiser',
	'help.title.guide': 'Guide – WEGweiser',
	'help.title.overview': 'Help – WEGweiser',
	'help.topic.admin': 'Administration',
	'help.topic.settings': 'Settings',
	'help.topic.signIn': 'Signing in',
} satisfies Partial<Messages>;
