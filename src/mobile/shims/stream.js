// Only Readable.fromWeb(body).pipe(zlib.createGunzip()), as the player list builder uses it.

export const Readable = {
	fromWeb(stream) {
		return {
			pipe(transform) {
				return transform.attach(stream);
			},
		};
	},
};

export default { Readable };
