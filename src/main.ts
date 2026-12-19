// The desktop main.ts, started after src/mobile/install.ts sets window.premovedDesktop.
import { started } from './mobile/install';

import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

void started
	.catch((err) => console.error(err))
	.then(() => bootstrapApplication(App, appConfig))
	.catch((err) => console.error(err));
