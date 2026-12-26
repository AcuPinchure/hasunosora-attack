// 目前在哪個畫面，以及哪些動作可以換到哪裡。不碰 DOM。

const NEXT = {
  loading: { loaded: 'title', failed: 'error' },
  error: { retryLoad: 'loading' },
  title: { start: 'levels', openSettings: 'settings', openCredits: 'credits' },
  levels: { play: 'characters', back: 'title' },
  characters: { choose: 'weapons' }, // back 回到開啟它的選單
  weapons: { depart: 'playing' }, // 同上
  credits: { back: 'title' },
  settings: {}, // back 回到開啟設定的畫面
  playing: { pause: 'paused', clearShown: 'cleared', downShown: 'downed' },
  paused: { resume: 'playing', restart: 'playing', changeCharacter: 'characters', changeWeapon: 'weapons', toLevels: 'levels', openSettings: 'settings' },
  cleared: { keepPlaying: 'playing', changeCharacter: 'characters', changeWeapon: 'weapons', toLevels: 'levels' },
  downed: { restart: 'playing', changeCharacter: 'characters', changeWeapon: 'weapons', toLevels: 'levels' },
};

const ESCAPE = { playing: 'pause', paused: 'resume', settings: 'back', levels: 'back', characters: 'back', weapons: 'back', credits: 'back' };
export const escapeAction = (screen) => ESCAPE[screen];

export function createFlow() {
  const listeners = [];
  let screen = 'loading';
  const opener = {}; // 設定、選角色與選武器各由哪個畫面開啟

  return {
    get screen() {
      return screen;
    },
    // 目前的畫面不接受的動作會被忽略
    send(action, payload) {
      const next = action === 'back' && opener[screen] ? opener[screen] : Object.hasOwn(NEXT[screen], action) && NEXT[screen][action];
      if (!next) return;
      const from = screen;
      if (action !== 'back' && ['settings', 'characters', 'weapons'].includes(next)) opener[next] = from;
      screen = next;
      for (const listener of listeners) listener({ screen, from, action, payload });
    },
    onChange: (listener) => listeners.push(listener),
  };
}
