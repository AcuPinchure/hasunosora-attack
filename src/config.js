// 可調整的設定值

// 角色檔收錄的表情：程式用的代號 → PMD 內的名稱
export const MORPHS = {
  blink: 'まばたき',
  happy: '笑い',
  smile: '微笑',
  calm: 'なごみ',
  surprised: 'びっくり',
  hau: 'はぅ',
  troubled: '困る',
  pout: 'ぷう',
  mouthA: 'あ',
  mouthO: 'お',
  blush: '頬（広）',
};

// 鏡頭：Project Zomboid 式的正交斜俯視。viewHeight 為畫面高度涵蓋的單位數，follow 越大跟得越緊
export const CAMERA = { yawDeg: 45, pitchDeg: 30, viewHeight: 7.4, lookY: 0.5, follow: 10 };

export const ARENA = { size: 30, spawn: { x: 0, z: 0, heading: Math.PI / 4 } };
export const PLAYER = { speed: 4, accelTime: 0.1, radius: 0.3, hp: 100, testDamage: 20 };

export const MAX_STEP = 1 / 60; // 規則一次最多計算這麼久，較長的一格會切開
export const MAX_FRAME = 0.1; // 卡頓時最多補算這麼久
