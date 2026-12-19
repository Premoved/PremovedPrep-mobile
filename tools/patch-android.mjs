#!/usr/bin/env node
// Idempotent: native libraries extracted at install, version from package.json, launcher icon
// and splash from resources/android/res.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GRADLE = path.join(ROOT, 'android', 'app', 'build.gradle');
const RESOURCES = path.join(ROOT, 'resources', 'android', 'res');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');

if (!existsSync(GRADLE)) {
	if (existsSync(`${GRADLE}.kts`)) {
		fail('android/app/build.gradle.kts: this script edits the Groovy build.gradle. Add the two changes by hand (see README).');
	}
	fail('android/app/build.gradle is missing: run `npx cap add android` first.');
}

const { version } = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const [major, minor, patch] = version.split('.').map((part) => Number.parseInt(part, 10));
const code = major * 10000 + minor * 100 + patch;

let text = readFileSync(GRADLE, 'utf8');
const before = text;

text = text.replace(/versionCode \d+/, `versionCode ${code}`).replace(/versionName "[^"]*"/, `versionName "${version}"`);

const MARK = '// PremovedPrep: native libraries extracted at install';
if (!text.includes(MARK)) {
	text += `
${MARK} (the engines run as processes from nativeLibraryDir).
android {
    packagingOptions {
        jniLibs {
            useLegacyPackaging true
        }
    }
}
`;
}

if (text !== before) {
	writeFileSync(GRADLE, text);
	console.log(`android/app/build.gradle updated (version ${version}, code ${code}).`);
} else {
	console.log('android/app/build.gradle already up to date.');
}

if (existsSync(RESOURCES)) {
	await cp(RESOURCES, RES, { recursive: true, force: true });
	console.log('Launcher icon and splash screen copied into android/app/src/main/res.');
} else {
	console.warn('resources/android/res is missing: the launcher icon stays Capacitor\'s.');
}

function fail(message) {
	console.error(message);
	process.exit(1);
}
