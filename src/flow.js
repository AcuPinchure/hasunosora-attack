// 目前在哪個畫面，以及哪些動作可以換到哪裡。不碰 DOM。

const NEXT = {
  loading: { loaded: 'title', failed: 'error' },
  error: { retryLoad: 'loading' },
  title: { start: 'levels', openSettings: 'settings', openCredits: 'credits' },
  levels: { play: 'playing', back: 'title' },
  credits: { back: 'title' },
  settings: {}, // back 回到開啟設定的畫面
  playing: { pause: 'paused', clearShown: 'cleared', downShown: 'downed' },
  paused: { resume: 'playing', restart: 'playing', toLevels: 'levels', openSettings: 'settings' },
  cleared: { keepPlaying: 'playing', toLevels: 'levels' },
  downed: { restart: 'playing', toLevels: 'levels' },
};

const ESCAPE = { playing: 'pause', paused: 'resume', settings: 'back', levels: 'back', credits: 'back' };
export const escapeAction = (screen) => ESCAPE[screen];

export function createFlow() {
  const listeners = [];
  let screen = 'loading';
  let opener = null;

  return {
    get screen() {
      return screen;
    },
    // 目前的畫面不接受的動作會被忽略
    send(action, payload) {
      const next = screen === 'settings' && action === 'back' ? opener : Object.hasOwn(NEXT[screen], action) && NEXT[screen][action];
      if (!next) return;
      const from = screen;
      if (next === 'settings') opener = from;
      screen = next;
      for (const listener of listeners) listener({ screen, from, action, payload });
    },
    onChange: (listener) => listeners.push(listener),
  };
}
