// Loose types for the plain-JavaScript ports.
export declare class Bridge {
	constructor(parts: { store: unknown; engines: unknown; databases: unknown; players: unknown; native: unknown });
	emit(event: string, data: unknown): void;
	on(event: string, handler: (data: unknown) => void): () => void;
	request(method: string, params: Record<string, unknown>): Promise<{ ok: boolean; value?: unknown; code?: string; message?: string }>;
}
