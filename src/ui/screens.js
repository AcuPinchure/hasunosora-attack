// 標題、選關、設定等選單。每次換畫面或換語言時重新產生內容。
import { CHARACTER_IDS, COLORS, WEAPON_IDS } from '../config.js';
import { RESOLUTIONS } from '../save.js';
import { statsOf } from '../sim/stats.js';
import { rectOf, screenWidth } from '../turn.js';
import { createGuard, onPress } from './press.js';
import { LANGUAGES } from './strings.js';

const MODEL_URL = 'https://www.deviantart.com/mmdblackcat/art/.%3AMMD-x-Love-Live%3A.-Rummy-Nijigasaki-DOWNLOAD-1003783615';
const LEVELS = ['3f', '2f', '1f', 'trial']; // 只有試煉已經做好，排在下面一整排
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3h1a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>';

const NOTED = new Set(['pistol', 'smg', 'rifle', 'saber', 'bat']); // 有特別之處要說明的武器

// 射擊途中會突然跳出來的畫面，先不接受按鈕（毫秒）
const SUDDEN = { cleared: 500, downed: 500 };

const KEYS = ['language', 'shake', 'resolution', 'shadow', 'impact', 'tutorial', 'character', 'weapon']; // 按下就套用的設定

// onSetting(key, value)：KEYS、volume、music、fullscreen。thumbnail() 為試煉的縮圖網址，onTurn() 為直向時要求轉畫面
export function createScreens(root, { i18n, save, send, onSetting, fullscreen, thumbnail, onTurn }) {
  const { t } = i18n;
  const element = document.createElement('div');
  element.className = 'screen';
  const rotate = document.createElement('div');
  rotate.className = 'rotate';
  root.append(element, rotate);
  const guard = createGuard();
  let screen = 'loading';
  let detail;
  let pick = null; // 正在下載的角色：{ id, percent, reason }，reason 為失敗的原因

  const button = (action, key, style = '') => `<button type="button" class="sign ${style}" data-action="${action}">${t(key)}</button>`;
  const menu = (key, ...buttons) => `<div class="panel menu"><h2>${t(key)}</h2>${buttons.join('')}</div>`;
  const choices = (name, values, current, label) =>
    `<div class="choices" role="group">${values
      .map((value) => `<button type="button" class="sign ${value === current ? 'primary' : ''}" aria-pressed="${value === current}" data-${name}="${value}">${label(value)}</button>`)
      .join('')}</div>`;

  const toggle = () => `<button type="button" class="sign" data-fullscreen="${fullscreen.active ? 'off' : 'on'}">${t(fullscreen.active ? 'exitFullscreen' : 'fullscreen')}</button>`;
  const fullscreenRow = () => {
    if (fullscreen.needsHint) return `<p class="hint">${t('fullscreenHint')}</p>`;
    return fullscreen.available ? `<span>${t('fullscreen')}</span>${choices('fullscreen', ['off', 'on'], fullscreen.active ? 'on' : 'off', t)}` : '';
  };

  const SCREENS = {
    loading: () => `<div class="panel plain"><h1>${t('title')}</h1><p class="percent">${t('loading', { percent: detail ?? 0 })}</p><div class="bar progress"><i style="width:${detail ?? 0}%"></i></div></div>`,
    error: () => `<div class="panel menu"><h2>${t(detail === 'noWebgl' ? 'noWebgl' : 'loadError')}</h2>${detail?.reason ? `<p class="reason">${t(`loadError.${detail.reason}`, detail)}</p>` : ''}${detail === 'noWebgl' ? '' : button('retryLoad', 'reload', 'primary')}</div>`,
    title: () => `<div class="titles"><h1>${t('title')}</h1>${i18n.language === 'en' ? '' : `<p>Hasunosora's Attack</p>`}<div class="stack">${button('start', 'start', 'primary')}${button('openSettings', 'settings')}${button('openCredits', 'credits')}${fullscreen.available ? toggle() : ''}</div></div>`,
    levels() {
      const cards = LEVELS.map((id) => {
        const open = id === 'trial';
        const done = save.data.cleared.includes(id);
        const picture = open ? `<span class="picture" style="background-image:url(${thumbnail()})"></span>` : `<span class="picture">${LOCK}</span>`;
        return `<button type="button" class="level ${done ? 'done' : ''}" data-level="${id}" ${open ? 'data-action="play"' : 'disabled'}>${picture}<span class="caption"><b>${t(`level.${id}`)}</b><small>${t(!open ? 'soon' : done ? 'done' : id === 'trial' && save.data.best ? 'best' : 'playable', save.data)}</small></span></button>`;
      });
      return `<div class="wide"><h2>${t('levels')}</h2><div class="levels">${cards.join('')}</div>${button('back', 'back')}</div>`;
    },
    // 左邊選項、中間留空露出後面的舞台、右邊說明與按鈕
    characters() {
      const id = pick?.id ?? save.data.character;
      const list = CHARACTER_IDS.map((one, i) => `<button type="button" class="sign ${one === id ? 'chosen' : ''}" aria-pressed="${one === id}" data-character="${one}" style="--tint:${COLORS[one]};--i:${i}">${t(`name.${one}`)}</button>`);
      const status = !pick ? '' : pick.reason ? `<p class="trouble">${t(`loadError.${pick.reason.reason}`, pick.reason)}</p><button type="button" class="sign" data-character="${id}">${t('reload')}</button>` : `<p class="fetching">${t('fetching', pick)}</p>`;
      return `<h2>${t('characters')}</h2><div class="rack cast">${list.join('')}</div><div class="about" aria-live="polite" style="--tint:${COLORS[id]}"><h3>${t(`name.${id}`)}</h3><p class="power"><small>${t('superpower')}</small><span lang="ja">${t(`power.${id}`)}</span></p><p>${t(`power.${id}.note`)}</p>${status}</div><div class="space"></div><div class="leave">${button('back', 'back')}<button type="button" class="sign primary" data-action="choose" ${pick ? 'disabled' : ''}>${t('choose')}</button></div>`;
    },
    weapons() {
      const { weapon } = save.data;
      const list = WEAPON_IDS.map((id, i) => `<button type="button" class="sign ${id === weapon ? 'chosen' : ''}" aria-pressed="${id === weapon}" data-weapon="${id}" style="--i:${i}">${t(`weapon.${id}`)}</button>`);
      const stats = Object.entries(statsOf(weapon)).map(([key, { value, best, share }]) => `<span>${t(`stat.${key}`)}</span><div class="bar" role="meter" aria-label="${t(`stat.${key}`)}" aria-valuemin="0" aria-valuemax="${Math.round(best * 10) / 10}" aria-valuenow="${Math.round(value * 10) / 10}"><i style="width:${share * 100}%"></i></div>`);
      return `<h2>${t('weapons')}</h2><div class="rack">${list.join('')}</div><div class="about" aria-live="polite"><h3>${t(`weapon.${weapon}`)}</h3><div class="stats">${stats.join('')}</div>${NOTED.has(weapon) ? `<p class="note">${t(`weapon.${weapon}.note`)}</p>` : ''}</div><div class="space"></div><div class="leave">${button('back', 'back')}${button('depart', 'depart', 'primary')}</div>`;
    },
    settings: () => `<div class="wide"><h2>${t('settings')}</h2><div class="panel settings">
      <span>${t('language')}</span>${choices('language', Object.keys(LANGUAGES), i18n.language, (id) => LANGUAGES[id])}
      <label for="volume">${t('volume')}</label><input id="volume" type="range" min="0" max="1" step="0.05" value="${save.data.volume}">
      <label for="music">${t('music')}</label><input id="music" type="range" min="0" max="1" step="0.05" value="${save.data.music}">
      <span>${t('shake')}</span>${choices('shake', ['off', 'weak', 'normal'], save.data.shake, t)}
      <span>${t('resolution')}</span>${choices('resolution', Object.keys(RESOLUTIONS), save.data.resolution, t)}
      <span>${t('shadow')}</span>${choices('shadow', ['off', 'on'], save.data.shadow, t)}
      <span>${t('impact')}</span>${choices('impact', ['off', 'on'], save.data.impact, t)}
      <button type="button" class="check" role="checkbox" aria-checked="${save.data.tutorial === 'on'}" data-tutorial="${save.data.tutorial === 'on' ? 'off' : 'on'}">${t('tutorial')}</button>
      ${fullscreenRow()}
      </div>${button('back', 'back')}</div>`,
    credits: () => `<div class="wide"><h2>${t('credits')}</h2><div class="panel credits"><p>${t('credit.model')}<br><a href="${MODEL_URL}" target="_blank" rel="noopener noreferrer">${t('credit.source')}</a></p><p>${t('credit.libs')}</p><p>${t('credit.fan')}</p></div>${button('back', 'back')}</div>`,
    playing: () => '',
    paused: () => menu('paused', button('resume', 'resume', 'primary'), button('restart', 'restart'), button('changeCharacter', 'changeCharacter'), button('changeWeapon', 'changeWeapon'), button('toLevels', 'levels'), button('openSettings', 'settings')),
    cleared: () => menu('cleared', button('toLevels', 'levels', 'primary'), button('keepPlaying', 'keepPlaying'), button('changeCharacter', 'changeCharacter'), button('changeWeapon', 'changeWeapon')),
    // detail 為這一次的成績：{ done, stage, best, fresh }
    downed: () => menu('downed', detail?.stage ? `<div class="result"><p>${t('result', detail)}</p><p class="${detail.fresh ? 'fresh' : ''}">${detail.fresh ? t('newBest') : t('best', detail)}</p></div>` : '', button('restart', 'retry', 'primary'), button('changeCharacter', 'changeCharacter'), button('changeWeapon', 'changeWeapon'), button('toLevels', 'levels')),
  };

  // 同一頁重畫時，留在原本捲到的位置
  const SCROLLING = ['.rack', '.about'];
  function render() {
    element.classList.remove('enter');
    const same = element.dataset.screen === screen;
    const parts = () => [element, ...SCROLLING.map((selector) => element.querySelector(selector))];
    const tops = same ? parts().map((part) => part?.scrollTop ?? 0) : [];
    element.dataset.screen = screen;
    element.innerHTML = SCREENS[screen]();
    parts().forEach((part, i) => part && (part.scrollTop = tops[i] ?? 0));
    rotate.innerHTML = `<p>${t('rotate')}</p><small>${t('locked')}</small><button type="button" class="sign primary">${t('turn')}</button>`;
    document.title = t('title');
    document.documentElement.lang = i18n.language;
  }

  onPress(rotate, onTurn);
  onPress(element, ({ dataset }) => {
    if (!guard.accepts()) return;
    if (dataset.action) return send(dataset.action);
    const key = KEYS.find((name) => name in dataset);
    if (!key) return;
    const value = dataset[key];
    onSetting(key, value);
    render();
    (element.querySelector(`[data-${key}="${value}"]`) ?? element.querySelector(`[data-${key}]`)).focus({ preventScroll: true }); // 勾選框按過之後值會相反
  });
  // 全螢幕只能由 click 啟動。要求手指也是在同一顆按鈕上按下的，換畫面後補發的 click 才不會誤觸
  let armed = null;
  const fullscreenButton = ({ target }) => target.closest('[data-fullscreen]');
  element.addEventListener('pointerdown', (event) => (armed = fullscreenButton(event)));
  element.addEventListener('click', (event) => {
    const pressed = fullscreenButton(event);
    if (pressed && (event.detail === 0 || pressed === armed)) onSetting('fullscreen', pressed.dataset.fullscreen);
  });
  fullscreen.onChange(() => {
    if (screen !== 'title' && screen !== 'settings') return;
    render();
    element.querySelector('[data-fullscreen]')?.focus({ preventScroll: true });
  });
  element.addEventListener('input', (event) => onSetting(event.target.id, Number(event.target.value)));
  i18n.onChange(render);
  render();

  return {
    show(next, payload) {
      screen = next;
      detail = payload;
      guard.open(SUDDEN[screen] ?? 0);
      render();
      element.classList.add('enter'); // 按鈕滑進來，只在換頁時
      element.querySelector('.rack [aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
      // 讓鍵盤可以直接操作選單；進入戰鬥時按鈕已經消失，空白鍵只會射擊
      (element.querySelector('.primary') ?? element.querySelector('button:not(:disabled)'))?.focus({ preventScroll: true });
    },
    // 選角色與選武器時中間的空位，left、right 是佔畫面寬度的比例
    room() {
      const space = element.querySelector('.space');
      if (!space) return { left: 0, right: 1 };
      const { left, width } = rectOf(space);
      return { left: left / screenWidth(), right: (left + width) / screenWidth() };
    },
    // 選定的動畫演完之前，整頁都不能按
    lock(on) {
      element.inert = on;
    },
    // 角色下載的狀況，完成後為 null
    picking(next) {
      const only = pick && next && pick.id === next.id && !pick.reason && !next.reason;
      pick = next;
      if (screen !== 'characters') return;
      // 只有百分比變動時不重畫，按到一半的按鈕才不會被換掉
      if (only) element.querySelector('.fetching').textContent = t('fetching', pick);
      else {
        const { character } = document.activeElement?.dataset ?? {};
        render();
        if (character) element.querySelector(`[data-character="${character}"]`).focus({ preventScroll: true });
      }
    },
    progress(percent) {
      if (screen !== 'loading' || detail === percent) return;
      detail = percent;
      render();
    },
  };
}
