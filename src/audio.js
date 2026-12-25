// 音效：全部由程式合成，啟動時先算好，播放時只建立來源節點。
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
  button: sound(0.09, 0.4, (t) => slide(t, 700, 980, 0.02) * fall(t, 0.022)),
};
const VARY = { shot: 0.06, shotgunShot: 0.05, smgShot: 0.07, rifleShot: 0.05, pump: 0.04, shell: 0.12, zombieHit: 0.08, zombieDie: 0.14, poof: 0.08, claw: 0.12, saberSwing: 0.08, saberHit: 0.07, batSwing: 0.08, batHit: 0.06 }; // 每次播放的音高隨機變化，連射才不單調

export function createAudio(makeContext) {
  let context = null;
  let master = null;
  let buffers = null;
  let volume = 1;
  const playing = [];

  const quietly = (promise) => promise?.catch?.(() => {});
  const apply = () => {
    if (master) master.gain.value = volume * volume * LOUD; // 平方後，滑桿的感覺比較平均
  };

  return {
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
