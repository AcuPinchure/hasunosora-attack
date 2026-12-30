// 可調整的設定值

// 角色檔收錄的表情：程式用的代號 → PMD 內的名稱。有好幾種寫法時列成陣列
export const MORPHS = {
  blink: 'まばたき',
  happy: '笑い',
  smile: '微笑',
  calm: 'なごみ',
  surprised: 'びっくり',
  hau: 'はぅ',
  troubled: '困る',
  pout: 'ぷう',
  angry: '怒り', // 眉毛
  serious: '真面目', // 眉毛
  grin: 'にやり', // 嘴角上揚
  glare: '睨み', // 瞪眼
  cross: ['ＸＸ', 'XX'], // 兩眼變成 XX
  mouthA: 'あ',
  mouthO: 'お',
  blush: '頬（広）',
};

// 每位角色的代表色，武器的主色跟著它走
export const COLORS = {
  ayumu: '#EE879D', setsuna: '#E94C53', ai: '#F18F3D', kasumi: '#FFE41C', shizuku: '#73C9F3', rina: '#9AA3AA',
  kanata: '#B44E8F', emma: '#8EC225', karin: '#565EA9', shioriko: '#39B184', mia: '#969788', lanzhu: '#E28984',
};

// 角色的代號，順序就是選角色畫面的順序
export const CHARACTER_IDS = Object.keys(COLORS);

// 武器的代號，順序就是選武器畫面的順序
export const WEAPON_IDS = ['pistol', 'shotgun', 'smg', 'rifle', 'saber', 'bat'];

// 鏡頭：Project Zomboid 式的正交斜俯視。viewHeight 為畫面高度涵蓋的單位數，follow 越大跟得越緊
export const CAMERA = { yawDeg: 45, pitchDeg: 30, viewHeight: 7.4, lookY: 0.5, follow: 10 };

export const ARENA = { size: 30, spawn: { x: 0, z: 0, heading: Math.PI / 4 } };
export const PLAYER = { speed: 3, accelTime: 0.1, radius: 0.3, hp: 100, testDamage: 20, shove: 1 / 3 }; // shove 為推著殭屍走時的速度倍率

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

const STEP_IN = { from: 0.02, to: 0.16, distance: 0.6 }; // 近戰前兩擊的小前衝，第三擊的比較遠

// 六種武器。muzzleAhead 為槍口離身體中心多遠，raised 為停火多久後才收回槍（預設見 FEEL.raisedSeconds）。
// rate 為每秒幾下。按住滑鼠、空白鍵或觸控拖曳時，每一種都連續攻擊
// feel 為手感：shake 鏡頭震動的距離、flash 槍口閃光的大小、stop 命中時停頓的秒數、tracer 曳光彈的長度、shell 彈殼的大小、
//   recoil 後座力（往後的距離、槍口抬起的角度、恢復的秒數）
export const WEAPONS = {
  pistol: { kind: 'gun', rate: 4, damage: 34, hands: ['L', 'R'], heat: { limit: 60, cooling: 24 }, muzzleAhead: 0.5, feel: { shake: 0.025, flash: 1, stop: 0.04, tracer: 1.53, shell: 1, recoil: { back: 0, rise: 0.35, seconds: 0.1 } } },
  shotgun: { kind: 'cone', rate: 1, arcDeg: 45, bands: [[2.5, 100], [4.5, 50]], muzzleAhead: 0.63, raised: 1.25, feel: { shake: 0.12, flash: 1.9, stop: 0.07, tracer: 0.7, shell: 1.8, recoil: { back: 0.085, rise: 0.45, seconds: 0.28 } } }, // bands 為 [多近以內, 傷害]
  smg: { kind: 'gun', rate: 10, damage: 34, heat: { limit: 3.125, cooling: 1.25 }, muzzleAhead: 0.5, feel: { shake: 0.02, flash: 0.85, stop: 0.02, tracer: 1.19, shell: 0.85, recoil: { back: 0.022, rise: 0.05, seconds: 0.08 } } }, // 連射幾秒過熱；不射時每秒冷卻幾秒份的熱度
  rifle: { kind: 'gun', rate: 9.6, damage: 50, burst: 3, rest: 0.5, muzzleAhead: 0.66, feel: { shake: 0.045, flash: 1.25, stop: 0.045, tracer: 2.38, shell: 1.25, recoil: { back: 0.04, rise: 0.1, seconds: 0.1 } } }, // 三連發，打完停 rest 秒
  // 璃奈大招專用的雙手機槍：左右輪流，各每秒 15 發，打中一次就倒。spread 為隨機散開的總角度（度）
  minigun: { kind: 'gun', rate: 30, damage: 50, spread: 20, hands: ['L', 'R'], muzzleAhead: 0.62, feel: { shake: 0.012, flash: 0.9, stop: 0.01, tracer: 1.4, shell: 0.85, recoil: { back: 0, rise: 0.05, seconds: 0.06 } } },
  // 近戰三擊。hitAt 為按下後幾秒命中（到 until 為止都算），reach 為距離；knock 為擊退、launch 為打飛的距離
  saber: {
    kind: 'melee',
    swings: [
      { damage: 100, hitAt: 0.08, until: 0.15, reach: 1.6, arcDeg: 120, dash: STEP_IN },
      { damage: 100, hitAt: 0.08, until: 0.15, reach: 1.6, arcDeg: 120, dash: STEP_IN },
      { damage: 100, hitAt: 0.12, until: 0.3, reach: 1.6, arcDeg: 360, dash: { from: 0.04, to: 0.24, distance: 1.5 } },
    ],
  },
  bat: {
    kind: 'melee',
    swings: [
      { damage: 50, hitAt: 0.12, until: 0.18, reach: 1.6, arcDeg: 120, dash: STEP_IN, knock: 0.8 },
      { damage: 50, hitAt: 0.12, until: 0.18, reach: 2.1, arcDeg: 120, dash: STEP_IN, knock: 0.8 }, // 比第一擊遠，剛被打退的才打得到
      { damage: 100, hitAt: 0.14, until: 0.3, reach: 1.6, arcDeg: 120, launch: 3, dash: { from: 0.04, to: 0.24, distance: 1.5 } },
    ],
  },
};

// 近戰連段，都從每一擊按下時算起：gap 後可接下一擊，超過 cancel 就回到第一擊，第三擊之後要等 cooldown。
// lock 之前不能自己走，shown 為每一擊的動作總長
export const MELEE = { steps: 3, gap: 0.5, cancel: 1, cooldown: 2, lock: 0.35, shown: [0.5, 0.5, 0.8] };

export const PUMP = { from: 0.14, seconds: 0.34, length: 0.085 }; // 霰彈槍開火後拉前護木：何時開始、多久、拉多遠

export const BUFFER = 0.5; // 可以攻擊之前這段時間內按下的，會記住一次

export const WEAPON = {
  bulletSpeed: 32,
  muzzleHeight: 0.73, // 由真實的骨架量出來的
};

// 殭屍，每一隻都相同。舉手到 swipe 秒開始往下揮，windup 秒時打中 reach 以內、前方 arcDeg 度的步夢，整個動作 claw 秒，每 interval 秒一次。
// 中彈頓 stagger 秒；死亡倒地 fall 秒後化煙，vanish 秒淡出；被打飛的先飛 flight 秒
export const ZOMBIE = {
  hp: 100, speed: 1.2, radius: 0.3, damage: 10, reach: 0.9, arcDeg: 120, swipe: 0.35, windup: 0.5, claw: 0.85, interval: 1.2,
  stagger: 0.15, appear: 0.4, fall: 0.6, vanish: 0.3, flight: 0.5,
};
// 開場 first 隻、至少離步夢 firstDistance；之後從場邊、至少離 distance，每 every 秒補一隻，同時最多 most 隻。打倒 goal 隻過關
export const WAVE = { first: 12, firstDistance: 7, distance: 5, every: 0.25, most: 24 };

// 試煉：沒有終點，每打倒 kills 隻升一階，殭屍變快、變多，血量不變。
// 共升 steps 次，平均地到達上限：速度為玩家的 speed 倍，出現的快慢與同時的數量為 WAVE 的 crowd 倍
export const TRIAL = { kills: 100, steps: 10, speed: 1.5, crowd: 5 };

// 集氣：full 為集滿需要的點數。造成 1 點傷害算 1 點，失去 1 HP 算 perHurt 點
export const CHARGE = { full: 1000, perHurt: 5 };

// 12 招大招。cast 為施放動作的秒數，期間不會受傷，站在原地（moves 為可以走動）；時間都從施放開始算起，角度為度
export const POWERS = {
  ayumu: { cast: 0.8, from: 0.2, to: 0.7, sweep: 0.15, width: 5, damage: 100 }, // 光束由身邊伸到牆邊需要 sweep 秒
  setsuna: { cast: 0.7, from: 0.3, spread: 0.25, reach: 4, damage: 100, launch: 2 },
  ai: { cast: 0.5, from: 0.2, hearts: 8, every: 0.375, speed: 14, touch: 0.25, blast: 3, damage: 100 }, // touch 為愛心的半徑
  kasumi: { cast: 0.95, leap: [0.3, 0.75], distance: 4, reach: 3, damage: 100, launch: 2.5, shock: { reach: 6, damage: 80, knock: 3, dizzy: 2 } }, // reach 以內倒下，shock.reach 以內擊退並暈 dizzy 秒
  shizuku: { cast: 0.7, from: 0.3, spread: 0.35, reach: 6, arcDeg: 90, damage: 100, launch: 2 },
  rina: { cast: 0.6, moves: true, from: 0.35, seconds: 7, arm: { id: 'minigun', spec: WEAPONS.minigun } },
  kanata: { cast: 0.7, from: 0.4, reach: 6 }, // 睡著的不會再醒，但打得倒
  emma: { cast: 0.8, from: 0.4, seconds: 8, reach: 3.5, heal: 6, slow: 0.4, tick: 0.5, damage: 7.5 }, // 每 tick 秒 damage
  karin: { cast: 0.8, from: 0.4, seconds: 5, ahead: 2.5, blast: 3, damage: 100, launch: 2.2 }, // 分身站在前方 ahead 的地方
  shioriko: { cast: 2.5, moves: true, from: 0.3, to: 2.3, reach: 5, pull: 4.5, spin: 2.6, near: 1.1, blast: 3, damage: 100, launch: 2.2 },
  // 期間改用巨大球棒，big 為放大幾倍。rate 為每秒揮幾下
  mia: { cast: 0.6, from: 0.6, seconds: 5, arm: { id: 'bat', big: 2.2, spec: { kind: 'melee', rate: 1, single: { damage: 100, hitAt: 0.14, until: 0.3, reach: 3.2, arcDeg: 180, launch: 5, dash: { from: 0.04, to: 0.24, distance: 1.5 } } } } },
  lanzhu: { cast: 0.5, from: 0.3, seconds: 6, haste: 1.8, touch: 0.95, damage: 100, launch: 1.6 },
};

export const BUBBLE = 0.86; // 彼方的泡泡半徑，子彈碰到泡泡就算打中

// 觸控沒有在瞄準時的面向：先保持原方向 hold 秒，再以 turnRate（rad/s）轉向移動的方向
export const FACING = { hold: 0.5, turnRate: 14 };

// 出場、倒下、慶祝的秒數。期間不能操作
export const ACTS = { spawn: 0.6, down: 1.5, cheer: 1.5 };

// 射擊與命中的手感
export const FEEL = {
  meleeStop: [0.06, 0.06, 0.12], // 近戰每一擊總共最多停頓多久
  raisedSeconds: 0.8, // 停火多久後才收回槍。比連點的間隔長，手臂才不會上上下下
  lowerSeconds: 0.25, // 收回槍需要的秒數。舉槍沒有過渡，開火的同一格就舉平
  recoilRise: 0.018, // 後座力退到底的秒數
  flashSeconds: 0.05,
  shakeHurt: 0.09, // 鏡頭震動的距離
  shakeMelee: { saber: [0.03, 0.03, 0.07], bat: [0.07, 0.07, 0.15] }, // 近戰命中時的震動，球棒比較重
  shakeSeconds: 0.12,
};

// 觸控搖桿：半徑（CSS px），以及死區占半徑的比例
export const TOUCH = { radius: 56, deadZone: 0.2 };
