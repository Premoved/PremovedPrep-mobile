// Inside a replay worker: the parent is the indexing worker that started it.

const data = new URL(self.location.href).searchParams.get('data');

export const workerData = data ? JSON.parse(data) : null;
export const isMainThread = false;

export const parentPort = {
	on(event, handler) {
		if (event === 'message') {
			self.addEventListener('message', (message) => handler(message.data));
		}
	},
	postMessage(message, transfer) {
		self.postMessage(message, transfer ?? []);
	},
};

export default { parentPort, workerData, isMainThread };
