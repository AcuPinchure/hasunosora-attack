// 進入點
import { createApp } from './app.js';

const test = new URLSearchParams(location.search).has('test');
const app = createApp({ canvas: document.getElementById('stage'), ui: document.getElementById('ui'), tools: test || 'debug' in document.documentElement.dataset }); // /debug/play 會顯示測試按鈕
if (test) window.__app = app; // 供瀏覽器測試使用
