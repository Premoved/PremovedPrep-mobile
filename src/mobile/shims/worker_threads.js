// The indexer runs here as a library; its Workers are Web Workers.

const shared = (globalThis.__premovedParent ??= { sink: null });

export function setParentSink(handler) {
	shared.sink = handler;
}

export const parentPort = {
	postMessage(message) {
		shared.sink?.(message);
	},
	on() {},
};

export const workerData = null;
export const isMainThread = true;

const STARTABLE = new Set(['replay-worker.js']);

export class Worker {
	constructor(script, options = {}) {
		const name = String(script).split(/[\\/]/).pop();
		if (!STARTABLE.has(name)) {
			throw new Error(`${name} cannot be started in the Android app`);
		}
		this.listeners = new Map();
		const data = encodeURIComponent(JSON.stringify(options.workerData ?? null));
		this.worker = new globalThis.Worker(`/${name}?data=${data}`);
		this.worker.onmessage = (event) => this.emit('message', event.data);
		this.worker.onerror = (event) => {
			event.preventDefault?.();
			this.emit('error', new Error(event.message || `${name} failed`));
		};
	}

	on(event, handler) {
		const handlers = this.listeners.get(event) ?? [];
		handlers.push(handler);
		this.listeners.set(event, handlers);
		return this;
	}

	emit(event, value) {
		for (const handler of this.listeners.get(event) ?? []) {
			handler(value);
		}
	}

	postMessage(message, transfer) {
		this.worker.postMessage(message, transfer ?? []);
	}

	terminate() {
		this.worker.terminate();
		return Promise.resolve(0);
	}
}

export default { parentPort, workerData, isMainThread, Worker, setParentSink };
