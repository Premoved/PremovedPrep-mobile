// node:fs for the bundled modules: only the calls the indexer and the queries make, over OPFS.

import { Buffer } from 'buffer';

// On globalThis: the indexer's bundle has its own copy of this module.
const shared = (globalThis.__premovedFs ??= { files: new Map(), remover: null });
const files = shared.files;

export function registerFile(path, file) {
	files.set(path, file);
}

export function unregisterFile(path) {
	files.delete(path);
}

export function setRemover(handler) {
	shared.remover = handler;
}

function missing(file) {
	const error = new Error(`ENOENT: no such file, open '${file}'`);
	error.code = 'ENOENT';
	return error;
}

export function existsSync(file) {
	return files.has(file);
}

export function openSync(file) {
	throw missing(file);
}

export function statSync(file) {
	const found = files.get(file);
	if (!found) {
		throw missing(file);
	}
	return { size: found.size, isFile: () => true, isDirectory: () => false };
}

export function fstatSync() {
	throw missing('');
}

export function readSync() {
	throw missing('');
}

export function closeSync() {}

export function rmSync(file) {
	shared.remover?.(file);
}

// Room is checked on the page before a run (freeSpace); here it is unknown.
export function statfsSync() {
	return { bavail: Number.MAX_SAFE_INTEGER, bsize: 1 };
}

export function createReadStream(file, { start = 0 } = {}) {
	const found = files.get(file);
	if (!found) {
		throw missing(file);
	}
	return {
		async *[Symbol.asyncIterator]() {
			const reader = found.slice(start).stream().getReader();
			try {
				for (;;) {
					const { done, value } = await reader.read();
					if (done) {
						return;
					}
					yield Buffer.from(value.buffer, value.byteOffset, value.byteLength);
				}
			} finally {
				reader.releaseLock();
			}
		},
	};
}

export default {
	existsSync,
	openSync,
	statSync,
	fstatSync,
	readSync,
	closeSync,
	rmSync,
	statfsSync,
	createReadStream,
	registerFile,
	unregisterFile,
	setRemover,
};
