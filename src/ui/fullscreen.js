// 全螢幕。只給觸控裝置用；iPhone 的 Safari 沒有這個功能，只能加入主畫面後從圖示開啟。
export function createFullscreen() {
  const root = document.documentElement;
  const touch = matchMedia('(pointer: coarse)').matches;
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;
  const supported = Boolean(document.fullscreenEnabled && root.requestFullscreen);
  return {
    available: touch && !installed && supported,
    needsHint: touch && !installed && !supported,
    get active() {
      return Boolean(document.fullscreenElement);
    },
    // 必須在玩家的點擊當下呼叫。被瀏覽器拒絕時維持原狀
    async set(on) {
      try {
        if (on) await root.requestFullscreen({ navigationUI: 'hide' });
        else if (document.fullscreenElement) await document.exitFullscreen();
      } catch (error) {
        console.warn(error);
      }
    },
    onChange: (listener) => document.addEventListener('fullscreenchange', listener),
  };
}
