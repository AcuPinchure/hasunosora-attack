// 大招動畫的示範頁，網址為 /debug/cutin。網址的 #ayumu@1.40 為角色與停住的秒數，可以直接分享某一格。
import * as THREE from 'three';
import { createAudio } from '../audio.js';
import { decodeChar } from '../char-format.js';
import { COLORS } from '../config.js';
import { createCharacterMesh } from '../render/character.js';
import { createCutin } from '../render/cutin.js';
import { createCutinView } from '../ui/cutin-view.js';
import { createI18n } from '../ui/i18n.js';

const FRAME = 1 / 60;
const NAMES = { ayumu: '步夢', setsuna: '雪菜', ai: '愛', kasumi: '霞', shizuku: '雫', rina: '璃奈', kanata: '彼方', emma: '艾瑪', karin: '果林', shioriko: '栞子', mia: '米雅', lanzhu: '嵐珠' };
const BEATS = { shut: '閉眼', open: '睜眼', hand: '伸手', row: '髮髻散開', push: '右揮', sweep: '揮回', surge: '火浪', pose: '招式名' };
const SHAPES = { fill: '填滿視窗', '16/9': '電腦 16:9', '19.5/9': '手機 19.5:9', '4/3': 'iPad 4:3' };
const SPEEDS = [0.1, 0.25, 0.5, 1];

document.body.innerHTML = `<div class="player">
  <header><h1><a href="debug/" aria-label="回開發工具">‹</a>大招動畫</h1>${Object.keys(COLORS).map((id) => `<button data-who="${id}">${NAMES[id]}</button>`).join('')}</header>
  <div class="room"><div class="frame fill"><canvas></canvas><div id="ui"></div><div class="note"></div></div></div>
  <footer>
    <div class="track"><input type="range" min="0" max="1" step="0.001" value="0" aria-label="時間"><span></span></div>
    <div class="row"><button data-do="play">暫停</button><button data-do="again">重播</button><button data-do="prev" aria-label="前一格">−1 格</button><button data-do="next" aria-label="後一格">+1 格</button><output></output>
      ${SPEEDS.map((speed) => `<button data-speed="${speed}">${speed}×</button>`).join('')}
      <span class="gap"></span><button data-do="loop">循環</button><button data-do="sound">聲音</button><button data-do="overlay">招式名</button>
      <select aria-label="畫面比例">${Object.entries(SHAPES).map(([value, name]) => `<option value="${value}">${name}</option>`).join('')}</select></div>
  </footer></div>`;
const $ = (selector) => document.querySelector(selector);
const [canvas, stage, note, slider, marks, clock] = ['canvas', '.frame', '.note', '.track input', '.track span', 'output'].map($);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
const view = createCutinView($('#ui'), { i18n: createI18n('zh-Hant') });
const audio = createAudio(() => new AudioContext());
const state = { id: null, playing: true, speed: 1, loop: true, sound: false, overlay: true };
let cutin = null;
let wanted = null;

// 動畫裡的圖形是隨機飛散的。每次都從同樣的亂數開始，來回拖曳時同一秒的畫面才會一樣
let seed = 1;
Math.random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  n = (n + Math.imul(n ^ (n >>> 7), 61 | n)) ^ n;
  return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
};

const last = () => cutin.timing.seconds - 0.001; // 停在最後一格
function begin() {
  seed = 1;
  cutin.start();
}
// 播放時接著往前算；停在某一格時一律從頭算，同一秒才會是同一個畫面
function seek(to, again = false) {
  const goal = Math.min(Math.max(to, 0), last());
  if (again || goal < cutin.time) begin();
  while (goal - cutin.time > 1e-5) cutin.update(Math.min(FRAME, goal - cutin.time));
}
function hush() {
  audio.stop();
}
function voice() {
  hush();
  if (state.sound && state.playing && state.speed === 1) audio.play(cutin.timing.sound);
}

function show() {
  if (!cutin) return;
  view.update(cutin.time);
  view.setVisible(state.overlay);
  document.documentElement.dataset.cutin = cutin.neon ? 'neon' : 'grey'; // 不顯示招式名時，灰階仍要在
  cutin.render();
  slider.value = cutin.time;
  clock.textContent = `${cutin.time.toFixed(2)} / ${cutin.timing.seconds.toFixed(2)} 秒`;
}
function buttons() {
  $('[data-do=play]').textContent = state.playing ? '暫停' : '播放';
  for (const button of document.querySelectorAll('button')) {
    const { who, speed, do: action } = button.dataset;
    button.classList.toggle('on', who ? who === state.id : speed ? Number(speed) === state.speed : ['loop', 'sound', 'overlay'].includes(action) && state[action]);
  }
}
const remember = () => history.replaceState(null, '', `${location.pathname}#${state.id}${state.playing ? '' : `@${cutin.time.toFixed(2)}`}`);

const meshes = {};
async function choose(id, at = null) {
  wanted = id;
  state.id = id;
  state.playing = at === null;
  buttons();
  note.textContent = '載入中…';
  hush();
  try {
    meshes[id] ??= fetch(__MODELS__.heroes[id].url).then((answer) => answer.arrayBuffer()).then((bytes) => createCharacterMesh(decodeChar(bytes)));
    const mesh = await meshes[id];
    if (wanted !== id) return; // 等的時候又選了別位
    cutin?.dispose();
    cutin = createCutin(renderer, mesh, { id, color: COLORS[id] });
    note.textContent = '';
    const { timing } = cutin;
    slider.max = last();
    marks.innerHTML = Object.entries(BEATS).filter(([key]) => key in timing).map(([key, name]) => `<button data-at="${timing[key]}" style="--at:${timing[key] / last()}">${name}</button>`).join('');
    view.show(id, COLORS[id]);
    begin();
    if (at !== null) seek(at, true);
    voice();
    remember();
    show();
  } catch (error) {
    delete meshes[id];
    if (wanted === id) note.textContent = `載入失敗：${error.message}`;
  }
}

function pauseAt(time) {
  state.playing = false;
  hush();
  seek(time, true);
  remember();
}
const ACTIONS = {
  play() {
    state.playing = !state.playing;
    if (!state.playing) hush();
    else if (cutin.time >= last() - 1e-4) ACTIONS.again();
    remember();
  },
  again() {
    state.playing = true;
    begin();
    voice();
    remember();
  },
  prev: () => pauseAt(cutin.time - FRAME),
  next: () => pauseAt(cutin.time + FRAME),
  loop: () => (state.loop = !state.loop),
  sound() {
    state.sound = !state.sound;
    audio.unlock();
    if (state.sound) ACTIONS.again(); // 聲音只能從頭放
    else hush();
  },
  overlay: () => (state.overlay = !state.overlay),
};
document.addEventListener('click', ({ target }) => {
  const { who, speed, at, do: action } = target.closest('button')?.dataset ?? {};
  if (who) return void choose(who);
  if (!cutin) return;
  if (speed) {
    state.speed = Number(speed);
    if (state.speed !== 1) hush();
  } else if (at) pauseAt(Number(at));
  else if (action) ACTIONS[action]();
  else return;
  buttons();
  show();
});
slider.addEventListener('input', () => {
  if (!cutin) return;
  pauseAt(Number(slider.value));
  buttons();
  show();
});
addEventListener('keydown', (event) => {
  const action = { Space: 'play', ArrowLeft: 'prev', ArrowRight: 'next', Home: 'again' }[event.code];
  if (!action || !cutin || event.target.matches('select')) return;
  event.preventDefault();
  if (event.repeat && action === 'play') return;
  ACTIONS[action]();
  buttons();
  show();
});
document.addEventListener('keyup', (event) => event.code === 'Space' && event.preventDefault()); // 按鈕有焦點時不要再按一次
$('select').addEventListener('change', ({ target }) => {
  stage.classList.toggle('fill', target.value === 'fill');
  if (target.value !== 'fill') stage.style.setProperty('--aspect', target.value.split('/').reduce((a, b) => a / b));
});
new ResizeObserver(([{ contentRect: { width, height } }]) => {
  if (!width || !height) return;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  if (!cutin) return;
  cutin.update(1e-6); // 依新的比例重新取景
  show();
}).observe(stage);

let before = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.1, (now - before) / 1000);
  before = now;
  if (!cutin || !state.playing) return;
  const next = cutin.time + dt * state.speed;
  if (next < last()) seek(next);
  else if (state.loop) ACTIONS.again();
  else {
    pauseAt(last());
    buttons();
  }
  show();
});

const [id, at] = location.hash.slice(1).split('@');
choose(id in COLORS ? id : 'ayumu', at === undefined || Number.isNaN(Number(at)) ? null : Number(at));
buttons();
