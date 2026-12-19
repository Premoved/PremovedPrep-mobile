// Raw deflate with a preset dictionary, which CompressionStream lacks (pako).

import * as exported from 'pako';

// pako 2 has named exports; older CommonJS builds only a default.
const pako = exported.inflateRaw ? exported : exported.default;

function withDictionary(options) {
	return options && options.dictionary ? { dictionary: options.dictionary } : undefined;
}

export function deflateRawSync(input, options) {
	return Buffer.from(pako.deflateRaw(input, withDictionary(options)));
}

export function inflateRawSync(input, options) {
	return Buffer.from(pako.inflateRaw(input, withDictionary(options)));
}

// The player list arrives gzipped: the browser's DecompressionStream, read in byte chunks.
export function createGunzip() {
	return {
		attach(stream) {
			const reader = stream.pipeThrough(new DecompressionStream('gzip')).getReader();
			return {
				async *[Symbol.asyncIterator]() {
					try {
						for (;;) {
							const { done, value } = await reader.read();
							if (done) {
								return;
							}
							yield value;
						}
					} finally {
						reader.releaseLock();
					}
				},
			};
		},
	};
}

export default { deflateRawSync, inflateRawSync, createGunzip };
