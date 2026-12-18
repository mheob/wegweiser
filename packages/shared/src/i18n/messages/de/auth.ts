/**
 * The sign-in, invitation and setup pages. A text that avoids the address has no `form`; the others
 * carry `du` (Beirat) and `Sie` (everyone else).
 */
export const auth = {
	'auth.codeLabel': 'Code aus der Authenticator-App',
	'auth.confirm': 'Bestätigen',
	'auth.continue': 'Weiter',
	'auth.invitation.accept': 'Einladung annehmen',
	'auth.invitation.heading': 'Einladung',
	'auth.invitation.problem.incomplete':
		'Dieser Link ist unvollständig. Bitte den ganzen Link aus der Einladung öffnen.',
	'auth.invitation.problem.invalid':
		'Dieser Link ist abgelaufen oder wurde schon benutzt. Bitte beim Admin einen neuen Link anfordern.',
	'auth.invitation.problem.rateLimited':
		'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
	'auth.invitation.problem.unknown':
		'Die Einladung konnte nicht angenommen werden. Bitte später noch einmal versuchen.',
	'auth.invitation.welcome.heading': 'Willkommen bei WEGweiser',
	'auth.invitation.welcome.text':
		'Mit dieser Einladung wird der Zugang zu WEGweiser eingerichtet. Das dauert etwa zwei Minuten.',
	'auth.logoAlt': 'Logo der WEG',
	'auth.password.hint':
		'{form, select, du {Dafür brauchst du eine Authenticator-App auf dem Handy, zum Beispiel die von Google oder Microsoft.} other {Dafür brauchen Sie eine Authenticator-App auf dem Handy, zum Beispiel die von Google oder Microsoft.}}',
	'auth.password.label': 'Passwort',
	'auth.password.mismatch': 'Die Passwörter stimmen nicht überein.',
	'auth.password.repeatLabel': 'Passwort wiederholen',
	'auth.password.resumeText':
		'Das Passwort ist schon gespeichert. Es fehlt nur noch die Authenticator-App.',
	'auth.password.tooShort': 'Mindestens 12 Zeichen.',
	'auth.problem.accountLocked': 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	'auth.problem.cancelled':
		'Das hat nicht geklappt oder wurde abgebrochen. Bitte noch einmal versuchen.',
	'auth.problem.invalidCode':
		'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
	'auth.problem.invalidCredentials': 'Das Passwort stimmt nicht.',
	'auth.problem.invitationInvalid': 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	'auth.problem.lastSignInMethod':
		'Das ist der letzte Zugang. Bitte zuerst einen anderen einrichten.',
	'auth.problem.linkFailed':
		'Das Konto ließ sich nicht verknüpfen. Vielleicht ist es schon mit einem anderen Zugang verknüpft.',
	'auth.problem.passwordExists': 'Es ist schon ein Passwort gespeichert.',
	'auth.problem.rateLimited': 'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
	'auth.problem.sessionNotFresh': 'Bitte zur Sicherheit erst ab- und wieder anmelden.',
	'auth.problem.signInExpired': 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	'auth.problem.title': 'Fehler',
	'auth.problem.tooManyCodes': 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	'auth.problem.unknown': 'Das hat nicht geklappt. Bitte später noch einmal versuchen.',
	'auth.qrAlt': 'QR-Code für die Authenticator-App',
	'auth.setup.done.heading': 'Geschafft',
	'auth.setup.done.text':
		'{form, select, du {Dein Zugang ist eingerichtet.} other {Ihr Zugang ist eingerichtet.}}',
	'auth.setup.finishWithPassword':
		'Bitte die Einrichtung mit Passwort und Authenticator-App abschließen.',
	'auth.setup.heading': 'Zugang einrichten',
	'auth.setup.lead':
		'{form, select, du {Wie möchtest du dich künftig anmelden?} other {Wie möchten Sie sich künftig anmelden?}}',
	'auth.setup.passkey.button': 'Passkey einrichten',
	'auth.setup.passkey.heading': 'Passkey (empfohlen)',
	'auth.setup.passkey.text':
		'{form, select, du {Du meldest dich mit Fingerabdruck, Gesicht oder der PIN deines Geräts an. Ein Passwort brauchst du dann nicht.} other {Sie melden sich mit Fingerabdruck, Gesicht oder der PIN Ihres Geräts an. Ein Passwort brauchen Sie dann nicht.}}',
	'auth.setup.passkey.unsupported': 'Dieses Gerät unterstützt keine Passkeys.',
	'auth.setup.password.heading': 'Passwort und Authenticator-App',
	'auth.setup.second.heading': 'Zweiten Zugang einrichten',
	'auth.setup.second.later': 'Später',
	'auth.setup.second.now': 'Jetzt einrichten',
	'auth.setup.second.text':
		'{form, select, du {Mit einem zweiten Zugang, zum Beispiel einem Passkey auf einem weiteren Gerät, kommst du auch hinein, wenn ein Gerät verloren geht.} other {Mit einem zweiten Zugang, zum Beispiel einem Passkey auf einem weiteren Gerät, kommen Sie auch hinein, wenn ein Gerät verloren geht.}}',
	'auth.setup.sessionExpired':
		'Die Einrichtung über diesen Link ist abgelaufen. Bitte beim Admin einen neuen Einladungslink anfordern.',
	'auth.setup.sso.heading': 'Google oder Microsoft',
	'auth.setup.sso.text':
		'{form, select, du {Du meldest dich mit deinem Google- oder Microsoft-Konto an. Die Sicherheit hängt dann an diesem Konto: Schalte dort die Bestätigung in zwei Schritten ein.} other {Sie melden sich mit Ihrem Google- oder Microsoft-Konto an. Die Sicherheit hängt dann an diesem Konto: Schalten Sie dort die Bestätigung in zwei Schritten ein.}}',
	'auth.signIn.back': 'Zurück',
	'auth.signIn.emailLabel': 'E-Mail-Adresse',
	'auth.signIn.error.accountLocked':
		'Zu viele falsche Codes. Bitte in {minutes, plural, one {# Minute} other {# Minuten}} noch einmal versuchen.',
	'auth.signIn.error.invalidCode':
		'Der Code stimmt nicht. Bitte den aktuellen Code aus der App eingeben.',
	'auth.signIn.error.invalidCredentials': 'E-Mail-Adresse oder Passwort stimmen nicht.',
	'auth.signIn.error.passkey':
		'Die Anmeldung mit dem Passkey hat nicht geklappt. Bitte noch einmal versuchen oder E-Mail und Passwort nutzen.',
	'auth.signIn.error.rateLimited':
		'Zu viele Versuche. Bitte in einer Minute noch einmal versuchen.',
	'auth.signIn.error.signInExpired':
		'Die Anmeldung ist abgelaufen. Bitte noch einmal mit E-Mail-Adresse und Passwort anmelden.',
	'auth.signIn.error.sso':
		'Dieses Konto ist mit keinem Zugang verknüpft. Ein Google- oder Microsoft-Konto lässt sich erst nach der Einrichtung über den Einladungslink verwenden.',
	'auth.signIn.error.tooManyCodes':
		'Zu viele falsche Codes. Bitte noch einmal mit E-Mail-Adresse und Passwort anmelden.',
	'auth.signIn.error.unknown':
		'Die Anmeldung hat nicht geklappt. Bitte später noch einmal versuchen.',
	'auth.signIn.heading': 'Anmelden',
	'auth.signIn.hint': 'Kein Zugang mehr? Der Admin schickt einen neuen Einladungslink.',
	'auth.signIn.or': 'oder',
	'auth.signIn.passkey': 'Mit Passkey anmelden',
	'auth.signIn.submit': 'Anmelden',
	'auth.sso.link.google': 'Google-Konto verknüpfen',
	'auth.sso.link.microsoft': 'Microsoft-Konto verknüpfen',
	'auth.sso.provider.google': 'Google',
	'auth.sso.provider.microsoft': 'Microsoft',
	'auth.sso.signIn.google': 'Mit Google anmelden',
	'auth.sso.signIn.microsoft': 'Mit Microsoft anmelden',
	'auth.totp.intro':
		'{form, select, du {Scanne den QR-Code mit deiner Authenticator-App.} other {Scannen Sie den QR-Code mit Ihrer Authenticator-App.}}',
	'auth.totp.manualSecret': 'Oder diesen Schlüssel von Hand eingeben:',
	'auth.totp.wait': 'Einen Moment bitte.',
} as const;
