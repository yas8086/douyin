import { startGame } from './app.js';
import { createBrowserEnv } from './platform/browser.js';

startGame(createBrowserEnv());
