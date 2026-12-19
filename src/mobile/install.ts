// Android counterpart of the desktop preload: window.premovedDesktop, set before the page starts.

import { Capacitor } from '@capacitor/core';

import { DesktopApi } from '../app/core/shell/desktop-bridge';
import { Bridge } from './bridge.js';
import { Databases } from './databases.js';
import { DatabaseWorker } from './db/client.js';
import { Engines } from './engines.js';
import { files } from './saf-files.js';
import { Native } from './native';
import { Players } from './players.js';
import { Settings } from './settings.js';
import { LocalStore } from './store.js';
import { MOBILE_VERSION } from './version';

const HANDS_OVER = /^(https?:\/\/|mailto:)/i;

// An unsaved Analysis Board reopens at the next start (draft slot: tools/patches.mjs).
const RESUME_KEY = 'premovedprep.mobile.resume';
const DRAFTS_KEY = 'premovedprep.drafts';
const DRAFT_SLOT = 'mobile';

function hasDraft(): boolean {
	try {
		const all: unknown = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? 'null');
		return typeof all === 'object' && all !== null && DRAFT_SLOT in all;
	} catch {
		return false;
	}
}

function resumeBoard(): void {
	try {
		const resume = localStorage.getItem(RESUME_KEY);
		if (!resume || !hasDraft() || !(location.pathname === '/' || location.pathname === '/home')) {
			return;
		}
		history.replaceState(history.state, '', resume);
	} catch {
		// Storage unavailable: the app opens as usual.
	}
}

// A leftover Documents/PremovedPrep is unreadable until Documents is picked; asked once.
const FOLDER_ASKED_KEY = 'premovedprep.mobile.left-folder-asked';

async function askForLeftFolder(store: LocalStore): Promise<void> {
	try {
		const state = await Native.folderState();
		if (!state.isDefault || !state.inherited || localStorage.getItem(FOLDER_ASKED_KEY)) {
			return;
		}
		localStorage.setItem(FOLDER_ASKED_KEY, '1');
		const { ok } = await Native.confirm({
			title: 'PremovedPrep folder',
			message:
				'The PremovedPrep folder in Documents is from an earlier installation of the app. Choose the Documents folder once, so the app can open the files in it.',
			ok: 'Choose',
			cancel: 'Later',
		});
		if (!ok) {
			return;
		}
		const picked = await Native.folderPick();
		if (picked.picked) {
			store.forgetFolder();
			await store.ensure();
		}
	} catch {
		// Nothing asked: the folder can still be picked in Local Resources.
	}
}

// localStorage reaches the disk seconds late, so the plugin also keeps the drafts when hidden.
const KEPT = { drafts: DRAFTS_KEY, resume: RESUME_KEY } as const;

function keepForRestart(): void {
	try {
		for (const [key, storage] of Object.entries(KEPT)) {
			void Native.keepSet({ key, value: localStorage.getItem(storage) ?? '' }).catch(() => undefined);
		}
	} catch {
		// Storage unavailable: nothing to keep.
	}
}

function savedAt(drafts: string | null): number {
	try {
		const all = JSON.parse(drafts ?? 'null') as Record<string, { savedAt?: number }> | null;
		return all?.[DRAFT_SLOT]?.savedAt ?? 0;
	} catch {
		return 0;
	}
}

async function restoreKept(): Promise<void> {
	try {
		const { values } = await Native.keepGet({ keys: Object.keys(KEPT) });
		const drafts = values['drafts'] || null;
		const resume = values['resume'] || null;
		if (drafts && savedAt(drafts) > savedAt(localStorage.getItem(DRAFTS_KEY))) {
			localStorage.setItem(DRAFTS_KEY, drafts);
			if (resume) {
				localStorage.setItem(RESUME_KEY, resume);
			}
		}
	} catch {
		// Nothing kept, or the plugin unavailable: localStorage as it is.
	}
}

function rememberBoard(): void {
	try {
		if (!location.pathname.startsWith('/analysis')) {
			localStorage.removeItem(RESUME_KEY);
			return;
		}
		const here = new URL(location.href);
		// ?fresh asks for an empty board: reopening with it would set the work aside.
		here.searchParams.delete('fresh');
		localStorage.setItem(RESUME_KEY, here.pathname + here.search);
	} catch {
		// Storage unavailable: nothing to remember.
	}
}

function install(): void {
	document.documentElement.classList.add('android');
	guardLongPress();

	const settings = new Settings();
	const store = new LocalStore(files, () => Native.folderState());
	let bridge: Bridge | null = null;
	const engines = new Engines(settings, Native, (event: string, data: unknown) => bridge?.emit(event, data));
	const worker = new DatabaseWorker(
		() => new Worker(new URL('./db/databases.worker', import.meta.url), { type: 'module' }),
	);
	const databases = new Databases(
		settings,
		worker,
		Native,
		(event: string, data: unknown) => bridge?.emit(event, data),
		// One worker per indexing run: Stop ends it.
		() => new Worker(new URL('./db/index.worker', import.meta.url), { type: 'module' }),
	);
	const players = new Players(
		settings,
		worker,
		Native,
		(event: string, data: unknown) => bridge?.emit(event, data),
		() => new Worker(new URL('./db/index.worker', import.meta.url), { type: 'module' }),
		(path: string) => Capacitor.convertFileSrc(path),
	);
	bridge = new Bridge({ store, engines, databases, players, native: Native });
	const local = bridge;

	const ready = engines.adoptBundled().catch((error: unknown) => {
		console.error('The bundled engine could not be read', error);
		return null;
	});
	// Before anything is written: whether the folder was already there.
	void askForLeftFolder(store);
	void store.ensure().catch(() => undefined);

	const answerers = new Map<string, () => unknown>();

	// No close event on Android: drafts are flushed whenever the app goes to the background.
	document.addEventListener('visibilitychange', () => {
		if (document.visibilityState !== 'hidden') {
			return;
		}
		rememberBoard();
		const answer = answerers.get('unsaved');
		void Promise.resolve()
			.then(answer)
			.catch(() => undefined)
			.then(keepForRestart);
	});

	const api: DesktopApi = {
		version: MOBILE_VERSION,
		platform: 'android',
		arch: 'arm64',
		titleBarHeight: 0,
		setTitleBarColors: async (color: string) => {
			await Native.systemBars({ darkBackground: isDark(color) }).catch(() => undefined);
			return true;
		},
		onAsk: (question: string, answer: () => unknown) => {
			answerers.set(question, answer);
			return () => answerers.delete(question);
		},
		bridge: {
			request: async (method: string, params: Record<string, unknown>) => {
				if (method === 'engine.list') {
					await ready;
				}
				return local.request(method, params);
			},
			on: (event: string, handler: (data: unknown) => void) => local.on(event, handler),
		},
	};
	window.premovedDesktop = api;

	window.open = ((url?: string | URL) => {
		const href = url === undefined ? '' : String(url);
		if (HANDS_OVER.test(href) && !href.startsWith(window.location.origin)) {
			void Native.openExternal({ url: href }).catch(() => undefined);
		}
		return null;
	}) as typeof window.open;
}

// Long press stands in for hover: native drags and the follow-up mouse/focus events are blocked.
const AFTER_RELEASE_MS = 600;
const STIRS_TOOLTIPS = [
	'mouseover',
	'mouseenter',
	'mouseout',
	'mouseleave',
	'pointerover',
	'pointerenter',
	'pointerout',
	'pointerleave',
	'focus',
	'focusin',
	'blur',
	'focusout',
	'click',
	'scroll',
];

function guardLongPress(): void {
	window.addEventListener(
		'dragstart',
		(event) => {
			event.preventDefault();
			event.stopImmediatePropagation();
		},
		{ capture: true },
	);

	let holding = false;
	let releasedAt = -Infinity;
	window.addEventListener('contextmenu', () => (holding = true), { capture: true });
	const release = (): void => {
		if (holding) {
			holding = false;
			releasedAt = performance.now();
		}
	};
	// Not pointercancel: Chrome sends it while the finger is still down.
	for (const type of ['pointerup', 'touchend', 'touchcancel']) {
		window.addEventListener(type, release, { capture: true, passive: true });
	}
	window.addEventListener('pointerdown', () => (releasedAt = -Infinity), { capture: true, passive: true });

	for (const type of STIRS_TOOLTIPS) {
		window.addEventListener(
			type,
			(event) => {
				if (holding || performance.now() - releasedAt < AFTER_RELEASE_MS) {
					event.stopImmediatePropagation();
					if (type === 'click') {
						event.preventDefault();
					}
				}
			},
			{ capture: true },
		);
	}
}

function isDark(color: string): boolean {
	const hex = /^#([0-9a-f]{6})$/i.exec(color.trim());
	if (!hex) {
		return false;
	}
	const value = parseInt(hex[1], 16);
	const r = (value >> 16) & 255;
	const g = (value >> 8) & 255;
	const b = value & 255;
	return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

if (Capacitor.getPlatform() === 'android') {
	install();
}

/** Resolves once the kept drafts are restored; main.ts starts the page after it. */
export const started: Promise<void> =
	Capacitor.getPlatform() === 'android' ? restoreKept().then(resumeBoard) : Promise.resolve();
