// Erzeugt die nativen Projekte (android/, ios/) und die Symbole aus dem Yggdra-Emblem.
// Läuft in den Cloud-Builds vor jedem Bau; wiederholbar (ändert nur, was fehlt).
import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import sharp from 'sharp';

const run = (cmd) => execSync(cmd, { stdio: 'inherit' });
const lesen = (p) => readFileSync(p, 'utf8');
const ersetzen = (p, alt, neu) => {
	const s = lesen(p);
	if (s.includes(neu)) return;
	if (!s.includes(alt)) throw new Error(`Stelle nicht gefunden in ${p}: ${alt.slice(0, 60)}`);
	writeFileSync(p, s.replace(alt, neu));
};

const EMBLEM = '../static/brand/emblem.png';
const HG = { r: 4, g: 13, b: 23, alpha: 1 }; // Markenfarbe des Symbols (nur Symbol/Startbild)

// 1. Symbole und Startbild
mkdirSync('assets', { recursive: true });
async function bild(groesse, anteil, ziel, durchsichtig = false) {
	const innen = Math.round(groesse * anteil);
	const logo = await sharp(EMBLEM).resize(innen, innen).png().toBuffer();
	await sharp({ create: { width: groesse, height: groesse, channels: 4, background: durchsichtig ? { r: 0, g: 0, b: 0, alpha: 0 } : HG } })
		.composite([{ input: logo, gravity: 'centre' }])
		.png()
		.toFile(ziel);
}
await bild(1024, 1, 'assets/icon-only.png');
await bild(1024, 0.72, 'assets/icon-foreground.png');
await sharp({ create: { width: 1024, height: 1024, channels: 4, background: HG } }).png().toFile('assets/icon-background.png');
await bild(2732, 0.25, 'assets/splash.png');
await bild(2732, 0.25, 'assets/splash-dark.png');
copyFileSync('assets/icon-only.png', 'www/icon.png');
copyFileSync('www/offline.html', 'www/index.html');
run('npx tauri icon assets/icon-only.png -o src-tauri/icons');
if (process.argv.includes('--nur-pc')) {
	console.log('PC-Symbole erzeugt.');
	process.exit(0);
}

// 2. Native Projekte
if (!existsSync('android')) run('npx cap add android');
if (!existsSync('ios')) run('npx cap add ios');
run('npx cap sync');
const farbe = '"#040d17"';
run(`npx capacitor-assets generate --android --ios --iconBackgroundColor ${farbe} --iconBackgroundColorDark ${farbe} --splashBackgroundColor ${farbe} --splashBackgroundColorDark ${farbe}`);

// 3. Android: Rechte, Signatur, Versionsnummern
const manifest = 'android/app/src/main/AndroidManifest.xml';
{
	const internet = '<uses-permission android:name="android.permission.INTERNET" />';
	const rechte = [
		'CAMERA',
		'POST_NOTIFICATIONS',
		'USE_BIOMETRIC',
		'RECORD_AUDIO',
		'MODIFY_AUDIO_SETTINGS',
		'ACCESS_COARSE_LOCATION',
		'ACCESS_FINE_LOCATION'
	];
	const s = lesen(manifest);
	const einzug = (s.match(/^([ \t]*)<uses-permission android:name="android\.permission\.INTERNET" \/>/m) || [, '    '])[1];
	const fehlend = rechte
		.filter((r) => !s.includes(`android.permission.${r}"`))
		.map((r) => `${einzug}<uses-permission android:name="android.permission.${r}" />`);
	if (!s.includes('android.hardware.camera"')) {
		fehlend.push(`${einzug}<uses-feature android:name="android.hardware.camera" android:required="false" />`);
	}
	if (fehlend.length) ersetzen(manifest, internet, `${internet}\n${fehlend.join('\n')}`);
}
const gradle = 'android/app/build.gradle';
ersetzen(gradle, `versionCode 1
        versionName "1.0"`, `versionCode((System.getenv("YGG_VERSION_CODE") ?: "1") as Integer)
        versionName(System.getenv("YGG_VERSION_NAME") ?: "1.0.0")`);
ersetzen(gradle, `    buildTypes {
        release {`, `    signingConfigs {
        release {
            // Upload-Schlüssel kommt als Geheimnis aus GitHub Actions, nie ins Repo.
            def ks = System.getenv("YGG_KEYSTORE_PATH")
            if (ks) {
                storeFile file(ks)
                storePassword System.getenv("YGG_KEYSTORE_PASSWORD")
                keyAlias System.getenv("YGG_KEY_ALIAS")
                keyPassword System.getenv("YGG_KEY_PASSWORD")
            }
        }
    }
    buildTypes {
        release {
            if (System.getenv("YGG_KEYSTORE_PATH")) {
                signingConfig signingConfigs.release
            }`);

// 4. iOS
// a) Info.plist: Gerät, Sprache, Domains, Begründungen für Kamera, Fotos, Face ID, Mikrofon, Ort, Push
const plist = 'ios/App/App/Info.plist';
{
	let s = lesen(plist);
	s = s.replace(
		/(<key>UIRequiredDeviceCapabilities<\/key>\s*<array>[\s\S]*?)<string>armv7<\/string>/,
		'$1<string>arm64</string>'
	);
	s = s.replace(/(<key>CFBundleDevelopmentRegion<\/key>\s*<string>)en(<\/string>)/, '$1de$2');
	const xml = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	const wert = (v) =>
		Array.isArray(v)
			? `<array>\n${v.map((x) => `\t\t<string>${xml(x)}</string>`).join('\n')}\n\t</array>`
			: typeof v === 'boolean'
				? `<${v}/>`
				: `<string>${xml(v)}</string>`;
	const eintraege = {
		WKAppBoundDomains: ['app.yggdra.pro', 'yggdra.pro'],
		NSCameraUsageDescription: 'Yggdra nutzt die Kamera für Fotos auf Baustellen, Belege und zum Scannen von Codes.',
		NSPhotoLibraryUsageDescription: 'Yggdra braucht Zugriff auf deine Fotos, damit du Bilder an Aufträge und Belege hängen kannst.',
		NSPhotoLibraryAddUsageDescription: 'Yggdra speichert Bilder auf Wunsch in deine Fotos.',
		NSFaceIDUsageDescription: 'Mit Face ID öffnest du Yggdra schnell und sicher.',
		NSMicrophoneUsageDescription: 'Yggdra nutzt das Mikrofon, wenn du der App etwas sagst.',
		NSSpeechRecognitionUsageDescription: 'Yggdra wandelt deine Sprache in Text um, damit du die App per Stimme bedienen kannst.',
		NSLocationWhenInUseUsageDescription: 'Yggdra zeigt dir Baustellen und Wege in deiner Nähe.',
		UIBackgroundModes: ['remote-notification'],
		ITSAppUsesNonExemptEncryption: false
	};
	const neu = Object.entries(eintraege)
		.filter(([k]) => !s.includes(`<key>${k}</key>`))
		.map(([k, v]) => `\t<key>${k}</key>\n\t${wert(v)}\n`)
		.join('');
	if (neu) {
		const ende = s.lastIndexOf('</dict>');
		if (ende < 0) throw new Error(`Kein schliessendes dict in ${plist}`);
		s = s.slice(0, ende) + neu + s.slice(ende);
	}
	writeFileSync(plist, s);
}
// b) Entitlements: Push über APNs (Produktion)
writeFileSync(
	'ios/App/App/App.entitlements',
	`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>aps-environment</key>
	<string>production</string>
</dict>
</plist>
`
);
// c) Projekt: Entitlements in beiden Konfigurationen (Debug, Release) eintragen
const pbx = 'ios/App/App.xcodeproj/project.pbxproj';
{
	const s = lesen(pbx);
	if (!s.includes('CODE_SIGN_ENTITLEMENTS')) {
		const neu = s.replace(/^([ \t]*)CODE_SIGN_STYLE = Automatic;$/gm, '$1CODE_SIGN_ENTITLEMENTS = App/App.entitlements;\n$&');
		if (neu === s) throw new Error(`CODE_SIGN_STYLE = Automatic nicht gefunden in ${pbx}`);
		writeFileSync(pbx, neu);
	}
}
// d) AppDelegate: Push-Token an Capacitor weiterreichen
const delegate = 'ios/App/App/AppDelegate.swift';
{
	const s = lesen(delegate);
	if (!s.includes('capacitorDidRegisterForRemoteNotifications')) {
		const ende = s.lastIndexOf('}');
		if (ende < 0) throw new Error(`Klassenende nicht gefunden in ${delegate}`);
		const methoden = `
    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        NotificationCenter.default.post(name: .capacitorDidRegisterForRemoteNotifications, object: deviceToken)
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        NotificationCenter.default.post(name: .capacitorDidFailToRegisterForRemoteNotifications, object: error)
    }
`;
		writeFileSync(delegate, s.slice(0, ende).replace(/\s*$/, '\n') + methoden + s.slice(ende));
	}
}
console.log('Hüllen eingerichtet.');
