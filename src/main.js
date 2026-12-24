// 進入點
import { createApp } from './app.js';

const app = await createApp({ canvas: document.getElementById('stage') });
if (new URLSearchParams(location.search).has('test')) window.__app = app; // 供瀏覽器測試使用
