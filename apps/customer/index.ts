import { registerRootComponent } from 'expo';
import { createElement } from 'react';
import { App } from './src/App';
import { CrashBoundary } from './src/CrashBoundary';
import { installGlobalHandlers } from './src/crash';

installGlobalHandlers();
registerRootComponent(() => createElement(CrashBoundary, null, createElement(App)));
