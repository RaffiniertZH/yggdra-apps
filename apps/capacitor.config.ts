import type { CapacitorConfig } from '@capacitor/cli';

// Die Hülle lädt die Live-App. Der Code der App liegt im Plattform-Repo,
// hier stehen nur die nativen Teile (Push, Kamera, Scanner, Teilen, Face ID).
const config: CapacitorConfig = {
	appId: 'pro.yggdra.app',
	appName: 'Yggdra',
	webDir: 'www',
	server: {
		url: 'https://app.yggdra.pro/app/',
		// Ohne Netz und ohne Gerätekopie: eigene Seite statt weisser Fehlerseite.
		errorPath: 'offline.html',
		allowNavigation: ['app.yggdra.pro', 'yggdra.pro']
	},
	ios: {
		// Service Worker im WKWebView nur mit App-Bound Domains (Info.plist WKAppBoundDomains).
		limitsNavigationsToAppBoundDomains: true,
		contentInset: 'never',
		scheme: 'Yggdra'
	},
	android: {
		allowMixedContent: false,
		captureInput: true
	},
	plugins: {
		SplashScreen: {
			launchShowDuration: 800,
			launchAutoHide: true,
			showSpinner: false
		},
		PushNotifications: {
			presentationOptions: ['badge', 'sound', 'alert']
		}
	}
};

export default config;
