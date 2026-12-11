// Schreibt die Export-Optionen für xcodebuild -exportArchive (Upload zu App Store Connect).
import { writeFileSync } from 'node:fs';

const ziel = process.argv[2];
if (!ziel) throw new Error('Zielpfad fehlt: node export-plist.mjs <datei>');
const team = process.env.TEAM_ID;
if (!team) throw new Error('TEAM_ID fehlt');

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
writeFileSync(
	ziel,
	`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
	<key>method</key>
	<string>app-store-connect</string>
	<key>teamID</key>
	<string>${esc(team)}</string>
	<key>signingStyle</key>
	<string>automatic</string>
	<key>destination</key>
	<string>upload</string>
</dict>
</plist>
`
);
console.log(`Export-Optionen geschrieben: ${ziel}`);
