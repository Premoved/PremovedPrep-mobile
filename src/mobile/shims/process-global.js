// The indexer reads its settings from process: no count workers on Android.

export const process = {
	env: { INDEX_COUNTERS: '0' },
	platform: 'android',
	versions: {},
	nextTick(callback, ...args) {
		queueMicrotask(() => callback(...args));
	},
};
