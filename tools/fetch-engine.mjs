#!/usr/bin/env node
// Puts Stockfish for Android where the plugin looks for it: the plugin's jniLibs, so Android installs it
// in nativeLibraryDir, the one place an app may run a binary from. The release is the desktop's: its tag
// is read from PremovedPrep-App/tools/fetch-engine.mjs.
//
// Either way one file, libstockfish.so: a universal build (ARMv8 and ARMv8 with Dot Product, one copy of the
// network), which picks its instruction set itself.
//
// First choice: this repository's build, with 16 KB page alignment, which runs on devices with 4 KB and
// with 16 KB pages (.github/workflows/engines.yml publishes it in the release stockfish-<tag>). Until that
// release exists, the official build, which runs only on 4 KB devices; PREMOVEDPREP_ENGINES_FROM=official
// takes that in any case.
//
// The binary is GPL-3.0 and stays out of the repository, as on the desktop.

import { execFileSync } from 'node:child_process';
import { createWriteStream, existsSync, readFileSync, readdirSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESKTOP = process.env.PREMOVEDPREP_DESKTOP
	? path.resolve(ROOT, process.env.PREMOVEDPREP_DESKTOP)
	: existsSync(path.join(ROOT, 'desktop', 'package.json'))
		? path.join(ROOT, 'desktop')
		: path.resolve(ROOT, '../PremovedPrep-App');
const STOCKFISH = 'official-stockfish/Stockfish';
const OWN = 'Premoved/PremovedPrep-mobile';
const INTO = path.join(ROOT, 'native', 'android', 'src', 'main', 'jniLibs', 'arm64-v8a');

function desktopTag() {
	const script = path.join(DESKTOP, 'tools', 'fetch-engine.mjs');
	if (existsSync(script)) {
		const found = /const TAG = '([^']+)'/.exec(readFileSync(script, 'utf8'));
		if (found) {
			return found[1];
		}
	}
	console.warn('The desktop app was not found; using sf_19.');
	return 'sf_19';
}

await rm(INTO, { recursive: true, force: true });
await mkdir(INTO, { recursive: true });

if (!(await ownBuilds())) {
	await stockfish();
}
checkPages();

// The 16 KB build of this repository's Engines workflow, if it is published for this version.
async function ownBuilds() {
	if (process.env.PREMOVEDPREP_ENGINES_FROM === 'official') {
		return false;
	}
	const tag = `stockfish-${desktopTag()}`;
	const release = await pick(OWN, tag, true);
	const assets = release?.assets ?? [];
	const asset = assets.find((entry) => entry.name === 'libstockfish.so');
	if (!asset) {
		console.warn(`No 16 KB build yet (release ${tag} of ${OWN}): taking the official build.`);
		return false;
	}
	console.log(`Downloading ${asset.name} (${tag})...`);
	await download(asset.browser_download_url, path.join(INTO, asset.name));
	console.log(`  -> ${path.relative(ROOT, path.join(INTO, asset.name))}`);
	return true;
}

// Whether each binary also runs on a device with 16 KB memory pages: every loaded segment must allow it.
function checkPages() {
	const PAGE = 16 * 1024;
	for (const name of readdirSync(INTO)) {
		const data = readFileSync(path.join(INTO, name));
		const phoff = Number(data.readBigUInt64LE(0x20));
		const size = data.readUInt16LE(0x36);
		const count = data.readUInt16LE(0x38);
		let fits = true;
		for (let i = 0; i < count; i++) {
			const at = phoff + i * size;
			if (data.readUInt32LE(at) !== 1) {
				continue;
			}
			const offset = data.readBigUInt64LE(at + 8);
			const vaddr = data.readBigUInt64LE(at + 16);
			const align = data.readBigUInt64LE(at + 48);
			if (align < BigInt(PAGE) || offset % BigInt(PAGE) !== vaddr % BigInt(PAGE)) {
				fits = false;
			}
		}
		console.log(fits ? `${name}: runs with 4 KB and 16 KB pages` : `${name}: 4 KB pages only (not for Google Play)`);
	}
}

async function stockfish() {
	const release = await pick(STOCKFISH, desktopTag());
	const assets = release.assets ?? [];
	const named = (pattern) => assets.find((asset) => pattern.test(asset.name));

	// A universal build picks its instruction set itself (from sf_19: stockfish-android-arm64-universal.tar.gz);
	// before it, the two ARMv8 builds.
	const universal =
		named(/^stockfish-android-arm64-universal\b/i) ??
		named(/^stockfish-android-armv8-universal\b/i) ??
		named(/^stockfish-android-universal\b/i);
	const wanted = universal
		? [{ asset: universal, as: 'libstockfish.so' }]
		: [
				{ asset: named(/^stockfish-android-armv8\.(tar|zip|tar\.gz)$/i), as: 'libstockfish.so' },
				{ asset: named(/^stockfish-android-armv8-dotprod\.(tar|zip|tar\.gz)$/i), as: 'libstockfish_dotprod.so' },
			];

	if (!wanted[0].asset) {
		fail(`Release ${release.tag_name} has no Android ARMv8 build. Assets: ${assets.map((a) => a.name).join(', ')}`);
	}

	for (const { asset, as } of wanted) {
		if (!asset) {
			continue;
		}
		await inWorkFolder(async (work) => {
			const archive = path.join(work, asset.name);
			console.log(`Downloading ${asset.name} (${release.tag_name})...`);
			await download(asset.browser_download_url, archive);
			execFileSync('tar', ['-xf', archive, '-C', work], { stdio: 'inherit' });
			const binary = await findBinary(work, archive);
			await place(binary, as);
		});
	}
}

async function place(binary, as) {
	await copyFile(binary, path.join(INTO, as));
	console.log(`  -> ${path.relative(ROOT, path.join(INTO, as))}`);
}

async function inWorkFolder(task) {
	const work = await mkdtemp(path.join(tmpdir(), 'premovedprep-engine-'));
	try {
		await task(work);
	} finally {
		await rm(work, { recursive: true, force: true });
	}
}

async function pick(repo, tag, optional = false) {
	const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN ?? '';
	const response = await fetch(`https://api.github.com/repos/${repo}/releases/tags/${tag}`, {
		headers: {
			'user-agent': 'premovedprep-build',
			accept: 'application/vnd.github+json',
			...(token ? { authorization: `Bearer ${token}` } : {}),
		},
	});
	if (optional && response.status === 404) {
		return null;
	}
	if (!response.ok) {
		const rate = response.headers.get('x-ratelimit-remaining') === '0' ? ' The rate limit is spent; set GITHUB_TOKEN.' : '';
		fail(`GitHub answered ${response.status} for ${repo} ${tag}.${rate}`);
	}
	return response.json();
}

async function download(url, to) {
	const response = await fetch(url, { headers: { 'user-agent': 'premovedprep-build' }, redirect: 'follow' });
	if (!response.ok || !response.body) {
		fail(`Downloading ${url} answered ${response.status}.`);
	}
	await pipeline(response.body, createWriteStream(to));
}

// The downloaded archive shares the `stockfish-` prefix, so it is excluded by path.
async function findBinary(root, archive) {
	const stack = [root];
	while (stack.length > 0) {
		const directory = stack.pop();
		for (const entry of await readdir(directory, { withFileTypes: true })) {
			const full = path.join(directory, entry.name);
			if (entry.isDirectory()) {
				stack.push(full);
			} else if (full !== archive && /^stockfish(-[\w-]+)?$/i.test(entry.name)) {
				return full;
			}
		}
	}
	fail('The archive held no stockfish binary.');
}

function fail(message) {
	console.error(message);
	process.exit(1);
}
