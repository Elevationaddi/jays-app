import { registerRootComponent } from 'expo';
import { createElement } from 'react';
import { App } from './src/App';
import { CrashBoundary } from './src/CrashBoundary';
import { installGlobalHandlers } from './src/crash';
import { registerServiceWorker } from './src/web-runtime';

installGlobalHandlers();
// Web only: offline start and update prompts for the installed app (no-op on phones).
registerServiceWorker();
registerRootComponent(() => createElement(CrashBoundary, null, createElement(App)));
