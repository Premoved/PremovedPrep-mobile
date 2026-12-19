import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
	// Fixed for good once published.
	appId: 'com.premoved.premovedprep',
	appName: 'PremovedPrep',
	webDir: 'www',
	android: {
		allowMixedContent: false,
	},
	plugins: {
		// Native requests: no CORS, and the HttpOnly refresh cookie stays out of the page's reach.
		CapacitorHttp: {
			enabled: true,
		},
		CapacitorCookies: {
			enabled: true,
		},
	},
};

export default config;
