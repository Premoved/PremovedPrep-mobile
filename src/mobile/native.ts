import { PluginListenerHandle, registerPlugin } from '@capacitor/core';

export interface FolderState {
	// granted: Android still allows the folder (a reinstall revokes it).
	readonly chosen: boolean;
	readonly granted: boolean;
	readonly display: string | null;
	readonly isDefault: boolean;
	// A leftover Documents/PremovedPrep, unreadable until the folder is picked.
	readonly inherited?: boolean;
}

export interface FileStat {
	readonly exists: boolean;
	readonly dir: boolean;
	readonly size: number;
	// Milliseconds since 1970.
	readonly mtime: number;
}

export interface DirEntry {
	readonly name: string;
	readonly dir: boolean;
	readonly size: number;
	readonly mtime: number;
}

export interface PremovedNativePlugin {
	info(): Promise<{ cpus: number; abi: string; sdk: number; engine: boolean; engines: string[] }>;
	freeSpace(): Promise<{ bytes: number; total: number }>;
	keepAwake(options: { on: boolean }): Promise<void>;
	openExternal(options: { url: string }): Promise<void>;
	systemBars(options: { darkBackground: boolean }): Promise<void>;

	engineOpen(options: { engine: string }): Promise<{ sessionId: string }>;
	engineSend(options: { sessionId: string; command: string }): Promise<void>;
	engineClose(options: { sessionId: string }): Promise<void>;

	folderPick(): Promise<FolderState & { picked: boolean }>;
	folderState(): Promise<FolderState>;
	keepSet(options: { key: string; value: string }): Promise<void>;
	keepGet(options: { keys: string[] }): Promise<{ values: Record<string, string | null> }>;
	confirm(options: { title: string; message: string; ok: string; cancel: string }): Promise<{ ok: boolean }>;

	// Paths relative to the picked folder, "/"-separated.
	fsList(options: { path: string }): Promise<{ exists: boolean; entries: DirEntry[] }>;
	fsStat(options: { path: string }): Promise<FileStat>;
	fsRead(options: { path: string }): Promise<{ text: string }>;
	fsWrite(options: { path: string; text: string }): Promise<void>;
	fsRename(options: { path: string; name: string }): Promise<void>;
	fsRemove(options: { path: string }): Promise<void>;
	fsMkdirs(options: { path: string }): Promise<void>;

	saveFile(options: { name: string; mime: string; base64: string }): Promise<{ saved: boolean }>;
	exportBegin(options: { name: string; mime: string }): Promise<{ saved: boolean; token?: string; name?: string }>;
	exportWrite(options: { token: string; base64: string }): Promise<void>;
	exportEnd(options: { token: string; ok: boolean }): Promise<void>;

	download(options: { url: string; name: string }): Promise<{ path: string; bytes: number }>;
	downloadRemove(options: { name: string }): Promise<void>;

	addListener(
		event: 'engineLine',
		handler: (data: { sessionId: string; line: string }) => void,
	): Promise<PluginListenerHandle>;
	addListener(event: 'engineClosed', handler: (data: { sessionId: string }) => void): Promise<PluginListenerHandle>;
}

export const Native = registerPlugin<PremovedNativePlugin>('PremovedNative');
