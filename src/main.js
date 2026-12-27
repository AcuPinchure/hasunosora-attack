// 進入點
import { createApp } from './app.js';

const query = new URLSearchParams(location.search);
const test = query.has('test');
const app = createApp({ canvas: document.getElementById('stage'), ui: document.getElementById('ui'), tools: test || query.has('debug'), bullets: query.get('bullets') }); // 網址加 ?debug 會顯示測試按鈕
if (test) window.__app = app; // 供瀏覽器測試使用
