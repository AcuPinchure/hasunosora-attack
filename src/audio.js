// 音效：由程式合成，啟動時先算好，播放時只建立來源節點。有檔案的（見 load）解碼後取代合成的。
import { TIMING } from './render/cutin-ayumu.js';
import { TIMING as FIRE } from './render/cutin-setsuna.js';

const TAU = Math.PI * 2;
const MOST = 24; // 同時存在的聲音上限，超過時停掉最舊的
const LOUD = 0.9;

// make(rate, length) → 波形。fn(t, noise) 回傳 -1..1，t 為秒
const sound = (seconds, gain, fn) => ({
  seconds,
  make(rate, length) {
    const data = new Float32Array(length);
    const fade = Math.min(length, Math.round(rate * 0.005));
    for (let i = 0; i < length; i++)
      data[i] = Math.max(-1, Math.min(1, gain * fn(i / rate, Math.random() * 2 - 1))) * Math.min(1, (length - 1 - i) / fade);
    return data;
  },
});
const fall = (t, seconds) => Math.exp(-t / seconds);
const tone = (t, frequency) => Math.sin(TAU * frequency * t);
// 頻率由 high 往 low 滑落的正弦波。以相位計算，音高才會連續
const slide = (t, high, low, speed) => Math.sin(TAU * (low * t + (high - low) * speed * (1 - Math.exp(-t / speed))));
const notes = (t, list, length) => list.reduce((sum, [start, frequency]) => (t < start ? sum : sum + (tone(t - start, frequency) + 0.35 * tone(t - start, frequency * 2)) * fall(t - start, length)), 0);

// 把噪音磨柔：share 越小越低沉。每次由 t 為 0 重新開始
function soft() {
  let value = 0;
  return (t, noise, share) => (value = (t === 0 ? 0 : value) + (noise - (t === 0 ? 0 : value)) * share);
}

export const SOUNDS = {
  // 短而清脆：一瞬間的噪音，加上往下滑的低音作為力道
  shot: sound(0.14, 0.85, (t, noise) => 0.75 * noise * fall(t, 0.016) + 0.75 * slide(t, 760, 130, 0.022) * fall(t, 0.038) + 0.18 * noise * fall(t, 0.05)),
  // 霰彈槍：低沉的一聲巨響與餘音；衝鋒槍：短促的「噠」；步槍：俐落的爆響
  shotgunShot: sound(0.5, 0.95, (() => {
    const air = soft();
    return (t, noise) => 0.8 * noise * fall(t, 0.022) + 0.9 * slide(t, 330, 48, 0.035) * fall(t, 0.11) + 1.5 * air(t, noise, 0.14) * fall(t, 0.13);
  })()),
  smgShot: sound(0.09, 0.62, (t, noise) => 0.8 * noise * fall(t, 0.01) + 0.6 * slide(t, 900, 220, 0.014) * fall(t, 0.02)),
  rifleShot: sound(0.2, 0.85, (t, noise) => 0.85 * noise * fall(t, 0.014) + 0.7 * slide(t, 620, 90, 0.022) * fall(t, 0.05) + 0.3 * noise * fall(t, 0.06)),
  pump: sound(0.34, 0.5, (t, noise) => {
    const clack = (at, pitch) => (t < at ? 0 : 0.8 * noise * fall(t - at, 0.012) + 0.5 * tone(t - at, pitch) * fall(t - at, 0.02));
    return clack(0, 620) + clack(0.17, 840);
  }),
  shell: sound(0.16, 0.16, (t) => (tone(t, 4300) + 0.6 * tone(t, 6100)) * (t < 0.07 ? fall(t, 0.02) : 0.6 * fall(t - 0.07, 0.018))),
  // 殭屍：中彈的悶響、倒下時往下滑的一聲、化煙的「啵」，以及舉手時的低鳴接著揮抓
  zombieHit: sound(0.16, 0.7, (t, noise) => 0.5 * noise * fall(t, 0.01) + 0.9 * slide(t, 420, 130, 0.025) * fall(t, 0.045) + 0.2 * tone(t, 900) * fall(t, 0.015)),
  zombieDie: sound(0.42, 0.5, (t, noise) => (slide(t, 560, 170, 0.16) + 0.4 * slide(t, 1120, 340, 0.16)) * (0.75 + 0.25 * tone(t, 13)) * fall(t, 0.16) + 0.25 * noise * fall(t, 0.015)),
  poof: sound(0.4, 1, (() => {
    const air = soft();
    return (t, noise) => 2.6 * air(t, noise, 0.16) * Math.min(1, t / 0.02) * fall(t, 0.1) + 0.6 * slide(t, 240, 620, 0.05) * fall(t, 0.05);
  })()),
  claw: sound(0.62, 0.6, (() => {
    const air = soft();
    return (t, noise) => {
      const growl = Math.sin(Math.PI * Math.min(1, t / 0.4)) * (0.35 * Math.sign(slide(t, 90, 150, 0.3)) + 0.4 * tone(t, 190));
      const swipe = t < 0.38 ? 0 : Math.sin(Math.PI * Math.min(1, (t - 0.38) / 0.2)) ** 2;
      return 0.45 * growl + 2.2 * swipe * air(t, noise, 0.3);
    };
  })()),
  hurt: sound(0.24, 0.55, (t) => slide(t, 620, 240, 0.08) * fall(t, 0.09) + 0.3 * Math.sign(tone(t, 180)) * fall(t, 0.05)),
  down: sound(0.95, 0.45, (t) => notes(t, [[0, 523], [0.17, 440], [0.34, 349], [0.52, 262]], 0.16)),
  clear: sound(1.3, 0.38, (t) => notes(t, [[0, 523], [0.11, 659], [0.22, 784], [0.36, 1047], [0.36, 1319]], 0.26)),
  // 光劍：電流的嗡鳴往上掃過，砍中時清亮的滋一聲
  saberSwing: sound(0.26, 0.5, (() => {
    const air = soft();
    return (t, noise) => {
      const swell = Math.sin(Math.PI * Math.min(1, t / 0.24)) ** 1.5;
      const hum = Math.sign(slide(t, 95, 190, 0.09)) * 0.28 + slide(t, 190, 420, 0.1) * 0.6;
      return swell * (hum + 1.6 * air(t, noise, 0.35));
    };
  })()),
  saberHit: sound(0.26, 0.7, (t, noise) => 0.6 * noise * fall(t, 0.012) + 0.55 * slide(t, 2600, 700, 0.03) * fall(t, 0.05) + 0.35 * Math.sign(tone(t, 130)) * noise * fall(t, 0.07) + 0.4 * slide(t, 260, 90, 0.05) * fall(t, 0.08)),
  // 球棒：低沉的破風聲，打中時厚實的一聲與木頭的脆響
  batSwing: sound(0.3, 1, (() => {
    const air = soft();
    return (t, noise) => Math.sin(Math.PI * Math.min(1, t / 0.28)) ** 2 * (3.2 * air(t, noise, 0.12) + 0.2 * slide(t, 170, 80, 0.1));
  })()),
  batHit: sound(0.32, 0.9, (t, noise) => 0.7 * noise * fall(t, 0.007) + 0.9 * slide(t, 240, 62, 0.03) * fall(t, 0.09) + 0.55 * (tone(t, 640) + 0.5 * tone(t, 1130)) * fall(t, 0.022)),
  // 第三擊：低音往下重重一沉
  finisher: sound(0.6, 0.85, (t, noise) => 0.9 * slide(t, 190, 38, 0.07) * fall(t, 0.2) + 0.45 * noise * fall(t, 0.03) + 0.3 * slide(t, 1500, 300, 0.09) * fall(t, 0.12)),
  overheat: sound(0.55, 0.45, (t, noise) => 0.5 * noise * fall(t, 0.16) + (t % 0.16 < 0.09 && t < 0.42 ? 0.4 * tone(t, 880) : 0)),
  // 大招：集滿、動畫（吸氣般的上升 → 睜眼的一擊），以及每一招放出的那一刻
  stage: sound(1.3, 0.5, (t, noise) => 0.8 * slide(t, 150, 42, 0.12) * fall(t, 0.3) + 0.2 * noise * fall(t, 0.03) + 0.4 * notes(t, [[0.1, 392], [0.22, 466], [0.34, 587], [0.48, 784]], 0.3)), // 試煉升階
  charged: sound(0.7, 0.34, (t) => notes(t, [[0, 784], [0.07, 988], [0.14, 1175], [0.21, 1568]], 0.2)),
  cutin: sound(1.7, 0.8, (() => {
    const air = soft();
    return (t, noise) => {
      const rise = t < 0.62 ? (t / 0.62) ** 2 * (0.35 * slide(t, 130, 900, 0.6) + 1.1 * air(t, noise, 0.25)) : 0;
      const hit = t < 0.62 ? 0 : 0.8 * slide(t - 0.62, 260, 46, 0.05) * fall(t - 0.62, 0.22) + 0.5 * noise * fall(t - 0.62, 0.04);
      const pose = t < 0.98 ? 0 : 0.3 * notes(t - 0.98, [[0, 659], [0, 988], [0.06, 1319], [0.12, 1976]], 0.22);
      return rise + hit + pose;
    };
  })()),
  // 雪菜：點火 → 往右一揮 → 轉一圈拖出火焰 → 火浪轟然湧上
  cutinSetsuna: sound(3, 0.8, (() => {
    const [air, low] = [soft(), soft()];
    const { open, push, sweep } = FIRE;
    const whoosh = (t, from, length) => (t < from || t > from + length ? 0 : Math.max(0, Math.sin((Math.PI * (t - from)) / length)) ** 1.5);
    return (t, noise) => {
      const [wind, rumble] = [air(t, noise, 0.25), low(t, noise, 0.05)];
      const light = t < open ? 0 : 0.6 * slide(t - open, 130, 330, 0.09) * fall(t - open, 0.13) + 1.2 * wind * fall(t - open, 0.12);
      const crackle = t > open && Math.abs(noise) > 0.985 ? 0.35 * noise : 0;
      const swings = 1.2 * wind * whoosh(t, push - 0.04, 0.32) + 1.6 * wind * whoosh(t, sweep - 0.04, 0.7);
      const wave = t < sweep ? 0 : Math.min(1, (t - sweep) / 0.8) * (2.6 * rumble + 0.7 * wind) + 0.7 * slide(t - sweep, 170, 40, 0.1) * fall(t - sweep, 0.35);
      return light + crackle + swings + wave;
    };
  })()),
  // 步夢：吸氣 → 眼角「叮」的一閃 → 伸手的一擊 → 髮髻散開，和弦依序響起
  cutinAyumu: sound(3, 0.75, (() => {
    const air = soft();
    const { shut, open, hand, row } = TIMING;
    const ting = [[open + 0.1, 2093], [open + 0.14, 3136]];
    const chord = [698, 880, 1047, 1319, 1760].map((pitch, i) => [row + 0.24 + i * 0.035, pitch]);
    return (t, noise) => {
      const breath = air(t, noise, 0.2);
      const inhale = t > shut && t < open ? 1.3 * breath * Math.sin((Math.PI / 2) * ((t - shut) / (open - shut))) ** 2 : 0;
      const wake = t < open ? 0 : 0.45 * slide(t - open, 180, 60, 0.05) * fall(t - open, 0.14);
      const hit = t < hand ? 0 : 0.85 * slide(t - hand, 280, 44, 0.055) * fall(t - hand, 0.26) + 0.5 * noise * fall(t - hand, 0.045) + 0.9 * breath * fall(t - hand, 0.2);
      const fly = t < row ? 0 : 1.1 * breath * Math.sin(Math.PI * Math.min(1, (t - row) / 0.4));
      return inhale + wake + hit + fly + 0.22 * notes(t, ting, 0.22) + 0.17 * notes(t, chord, 0.3);
    };
  })()),
  power_ayumu: sound(0.7, 0.55, (t, noise) => Math.min(1, t / 0.03) * Math.min(1, (0.65 - t) / 0.15) * (0.35 * Math.sign(tone(t, 110)) * 0.5 + 0.4 * tone(t, 440 + 12 * tone(t, 9)) + 0.3 * tone(t, 662) + 0.18 * noise) + 0.8 * slide(t, 700, 60, 0.06) * fall(t, 0.14)),
  power_setsuna: sound(1, 1, (() => {
    const air = soft();
    return (t, noise) => 3 * air(t, noise, 0.12) * Math.min(1, t / 0.03) * fall(t, 0.28) + 0.9 * slide(t, 200, 36, 0.1) * fall(t, 0.24);
  })()),
  power_ai: sound(0.4, 0.45, (t) => slide(t, 500, 1300, 0.08) * fall(t, 0.12) + 0.4 * tone(t, 1760) * fall(t, 0.08)),
  power_kasumi: sound(1, 0.9, (t, noise) => 0.95 * slide(t, 170, 34, 0.08) * fall(t, 0.26) + 0.6 * noise * fall(t, 0.035) + 0.28 * notes(t, [[0.04, 1568], [0.1, 2093], [0.16, 2637]], 0.16)),
  power_shizuku: sound(1, 1, (() => {
    const air = soft();
    return (t, noise) => 2.8 * air(t, noise, 0.3) * Math.min(1, t / 0.09) * fall(t, 0.24) + 0.4 * slide(t, 280, 760, 0.12) * fall(t, 0.1) + 0.2 * tone(t, 900 + 500 * tone(t, 17)) * fall(t, 0.16);
  })()),
  power_rina: sound(0.8, 0.36, (t) => Math.sign(tone(t, [330, 494, 659, 988, 1319][Math.min(4, Math.floor(t / 0.07))])) * 0.5 * fall(Math.max(0, t - 0.28), 0.14) + 0.3 * tone(t, 1976) * fall(t, 0.2)),
  power_kanata: sound(1.2, 0.36, (t) => notes(t, [[0, 1319], [0.12, 988], [0.24, 784], [0.4, 659]], 0.3)),
  power_emma: sound(1.6, 0.32, (t) => notes(t, [[0, 392], [0.1, 494], [0.2, 587], [0.32, 784], [0.32, 988]], 0.45)),
  power_karin: sound(1, 0.4, (t, noise) => notes(t, [[0, 1175], [0.05, 1568], [0.1, 2349]], 0.24) + 0.5 * slide(t, 180, 60, 0.08) * fall(t, 0.2) + 0.25 * noise * fall(t, 0.02)),
  power_shioriko: sound(1, 1, (() => {
    const air = soft();
    return (t, noise) => 2.8 * air(t, noise, 0.2) * Math.min(1, t / 0.02) * fall(t, 0.22) + 0.6 * slide(t, 420, 60, 0.07) * fall(t, 0.2) + 0.25 * notes(t, [[0, 1175], [0.09, 1760]], 0.2);
  })()),
  power_mia: sound(0.7, 1, (t, noise) => 0.8 * noise * fall(t, 0.008) + 0.9 * slide(t, 300, 60, 0.03) * fall(t, 0.13) + 0.6 * (tone(t, 760) + 0.5 * tone(t, 1340)) * fall(t, 0.05)),
  power_lanzhu: sound(1.3, 0.42, (() => {
    const air = soft();
    return (t, noise) => notes(t, [[0, 587], [0.08, 880], [0.16, 1175], [0.26, 1760]], 0.32) + 1.6 * air(t, noise, 0.3) * Math.sin(Math.PI * Math.min(1, t / 0.4));
  })()),
  wind: sound(2.1, 0.8, (() => {
    const air = soft();
    return (t, noise) => 2.4 * air(t, noise, 0.1 + 0.12 * (t / 2.1)) * Math.min(1, t / 0.3) * Math.min(1, (2.1 - t) / 0.15) * (0.75 + 0.25 * tone(t, 3 + t * 1.5));
  })()),
  heartPop: sound(0.3, 0.6, (t, noise) => slide(t, 420, 1100, 0.03) * fall(t, 0.06) + 0.5 * slide(t, 200, 70, 0.03) * fall(t, 0.08) + 0.3 * noise * fall(t, 0.01)),
  bubblePop: sound(0.2, 0.5, (t, noise) => slide(t, 380, 1500, 0.025) * fall(t, 0.035) + 0.4 * noise * fall(t, 0.008)),
  slashes: sound(0.8, 0.7, (t, noise) => [0, 0.08, 0.16, 0.24].reduce((sum, at) => (t < at ? sum : sum + 0.45 * noise * fall(t - at, 0.02) + 0.35 * slide(t - at, 3000, 900, 0.03) * fall(t - at, 0.07)), 0) + 0.5 * slide(t, 160, 45, 0.08) * fall(t, 0.2)),
  zap: sound(0.16, 0.32, (t, noise) => Math.sign(tone(t, 160 + 900 * fall(t, 0.03))) * noise * fall(t, 0.045)),
  select: sound(0.09, 0.4, (t) => slide(t, 700, 980, 0.02) * fall(t, 0.022)),
};
const VARY = { shot: 0.06, shotgunShot: 0.05, smgShot: 0.07, rifleShot: 0.05, pump: 0.04, shell: 0.12, zombieHit: 0.08, zombieDie: 0.14, poof: 0.08, claw: 0.12, saberSwing: 0.08, saberHit: 0.07, batSwing: 0.08, batHit: 0.06, heartPop: 0.1, bubblePop: 0.2, zap: 0.15 }; // 每次播放的音高隨機變化，連射才不單調

export function createAudio(makeContext) {
  let context = null;
  let master = null;
  let buffers = null;
  const files = new Map(); // 名稱 → 檔案內容的 Promise
  let volume = 1;
  const playing = [];

  const quietly = (promise) => promise?.catch?.(() => {});
  const apply = () => {
    if (master) master.gain.value = volume * volume * LOUD; // 平方後，滑桿的感覺比較平均
  };

  async function decode(name) {
    try {
      buffers[name] = await context.decodeAudioData((await files.get(name)).slice(0));
    } catch {} // 沿用合成的
  }

  return {
    // 改用檔案的聲音，bytes 為 Promise<ArrayBuffer>。失敗時沿用合成的
    load(name, bytes) {
      bytes.catch(() => {});
      files.set(name, bytes);
      if (buffers) decode(name);
    },

    get state() {
      return context?.state ?? 'locked';
    },

    // 瀏覽器要求在玩家操作時才能啟用。可以重複呼叫
    unlock() {
      if (context) return;
      try {
        context = makeContext();
      } catch {
        return; // 不支援時安靜地玩
      }
      master = context.createGain();
      const limiter = context.createDynamicsCompressor(); // 同時很多聲音時不爆音
      master.connect(limiter);
      limiter.connect(context.destination);
      apply();
      buffers = Object.fromEntries(
        Object.entries(SOUNDS).map(([name, { seconds, make }]) => {
          const length = Math.round(context.sampleRate * seconds);
          const buffer = context.createBuffer(1, length, context.sampleRate);
          buffer.getChannelData(0).set(make(context.sampleRate, length));
          return [name, buffer];
        }),
      );
      for (const name of files.keys()) decode(name);
      quietly(context.resume());
    },

    play(name) {
      if (!buffers || context.state !== 'running') return;
      while (playing.length >= MOST) playing.shift().stop();
      const source = context.createBufferSource();
      source.buffer = buffers[name];
      source.playbackRate.value = 1 + (VARY[name] ?? 0) * (Math.random() * 2 - 1);
      source.connect(master);
      source.onended = () => {
        source.disconnect();
        const at = playing.indexOf(source);
        if (at >= 0) playing.splice(at, 1);
      };
      playing.push(source);
      source.start();
    },

    // 停掉還在播放的聲音，之後仍可播放
    stop() {
      for (const source of [...playing]) source.stop();
    },

    setVolume(value) {
      volume = value;
      apply();
    },
    suspend: () => quietly(context?.suspend()),
    resume: () => quietly(context?.resume()),
  };
}
