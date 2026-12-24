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
export const PLAYER = { speed: 3, accelTime: 0.1, radius: 0.3, hp: 100, testDamage: 20 };

export const MAX_STEP = 1 / 60; // 規則一次最多計算這麼久，較長的一格會切開
export const MAX_FRAME = 0.1; // 卡頓時最多補算這麼久

export const GAIT = {
  cycle: [0.53, 0.95], // 一個循環（左右各一步）前進的距離：慢速、全速
  reach: 0.18, // 著地的腳前後各伸多遠。距離固定，所以全速時有一段騰空
  lift: [0.04, 0.09],
  maxTwist: Math.PI / 4, // 穩定時上半身最多相對骨盆扭轉 45 度
  flip: [1.92, 1.22], // 移動與瞄準相差超過 110 度改成倒退，小於 70 度才改回前進
  hipRate: 14, // 骨盆轉動的最快速度（rad/s）
  turnAt: 0.6, // 站著時扭轉超過這個角度才移動腳步
};

export const WEAPON = {
  clickRate: 8, // 滑鼠與空白鍵：每秒最多幾發，按一下一發
  autoRate: 6, // 觸控拖曳瞄準時每秒幾發
  bulletSpeed: 32,
  muzzleHeight: 0.55,
  muzzleAhead: 0.5,
  muzzleSide: 0.12,
};

// 靶子：幾發擊倒、倒下幾秒後立起來、位置
export const TARGET = { hits: 3, downSeconds: 2, radius: 0.42, at: [[3.5, -1.5], [-1.5, -4], [-4, 1.5], [1.5, 4]] };

// 觸控沒有在瞄準時的面向：先保持原方向 hold 秒，再以 turnRate（rad/s）轉向移動的方向
export const FACING = { hold: 0.5, turnRate: 14 };

// 出場、倒下、慶祝的秒數。期間不能操作
export const ACTS = { spawn: 0.6, down: 1.5, cheer: 1.5 };
