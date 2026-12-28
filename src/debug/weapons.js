// 開發用的武器檢視頁：六種武器 × 十二個代表色。網址為 /debug/weapons
import * as THREE from 'three';
import { COLORS, WEAPON_IDS } from '../config.js';
import { createOrbitInput, createPreview } from '../render/preview.js';
import { createSet } from '../render/set.js';
import { STRINGS } from '../ui/strings.js';

const text = STRINGS['zh-Hant'];
const NAMES = { ayumu: '步夢', setsuna: '雪菜', ai: '愛', kasumi: '霞', shizuku: '雫', rina: '璃奈', kanata: '彼方', emma: '艾瑪', karin: '果林', shioriko: '栞子', mia: '米雅', lanzhu: '嵐珠' };

document.body.className = 'weapons';
document.body.innerHTML = `
  <canvas id="stage"></canvas><div id="all" hidden></div>
  <h1><a href="debug/">‹</a>武器檢視<small>拖曳旋轉，滾輪或雙指縮放</small></h1>
  <nav id="weapons">${WEAPON_IDS.map((id) => `<button data-weapon="${id}">${text[`weapon.${id}`]}</button>`).join('')}<button data-all>六種並排</button></nav>
  <nav id="colors">${Object.entries(COLORS).map(([who, color]) => `<button data-color="${who}"><i style="background:${color}"></i>${NAMES[who]}<small>${color}</small></button>`).join('')}</nav>`;
const [canvas, all] = [document.querySelector('#stage'), document.querySelector('#all')];

function start(target) {
  const renderer = new THREE.WebGLRenderer({ canvas: target, antialias: true, preserveDrawingBuffer: target !== canvas });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const set = createSet(renderer);
  set.go('weapons');
  const preview = createPreview(set);
  return { renderer, preview, render: () => set.render(preview.scale) };
}
const main = start(canvas);
createOrbitInput(canvas, main.preview).enabled = true;
const small = start(Object.assign(document.createElement('canvas'), { style: 'position:fixed;left:-9999px;width:640px;height:400px' }));
document.body.append(small.renderer.domElement);
small.renderer.setSize(640, 400);

const state = { weapon: WEAPON_IDS[0], color: 'ayumu', all: false };
function show() {
  const color = COLORS[state.color];
  main.preview.show(state.weapon, color);
  all.hidden = !state.all;
  canvas.style.visibility = state.all ? 'hidden' : '';
  if (state.all)
    all.innerHTML = WEAPON_IDS.map((id) => {
      small.preview.show(id, color);
      small.render();
      return `<figure><img src="${small.renderer.domElement.toDataURL()}" alt=""><figcaption>${text[`weapon.${id}`]}</figcaption></figure>`;
    }).join('');
  for (const button of document.querySelectorAll('button'))
    button.classList.toggle('on', 'all' in button.dataset ? state.all : button.dataset.weapon ? !state.all && button.dataset.weapon === state.weapon : button.dataset.color === state.color);
}
document.addEventListener('click', ({ target }) => {
  const { weapon, color, all: together } = target.closest('button')?.dataset ?? {};
  if (weapon) Object.assign(state, { weapon, all: false });
  else if (color) state.color = color;
  else if (together !== undefined) state.all = true;
  else return;
  show();
});
function resize() {
  main.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  main.renderer.setSize(innerWidth, innerHeight, false);
}
addEventListener('resize', resize);
resize();
show();
let last = performance.now();
main.renderer.setAnimationLoop((now) => {
  main.preview.update(Math.min(0.1, (now - last) / 1000));
  last = now;
  if (!state.all) main.render();
});
