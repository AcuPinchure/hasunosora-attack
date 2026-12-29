// 音效：由程式合成，啟動時先算好，播放時只建立來源節點。有檔案的（見 load）解碼後取代合成的。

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
  // 殭屍：中彈的悶響、化煙的「啵」，以及舉手時的低鳴接著揮抓
  zombieHit: sound(0.16, 0.7, (t, noise) => 0.5 * noise * fall(t, 0.01) + 0.9 * slide(t, 420, 130, 0.025) * fall(t, 0.045) + 0.2 * tone(t, 900) * fall(t, 0.015)),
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
  // 大招：集滿，以及每一招放出的那一刻。動畫沒有聲音
  stage: sound(1.3, 0.5, (t, noise) => 0.8 * slide(t, 150, 42, 0.12) * fall(t, 0.3) + 0.2 * noise * fall(t, 0.03) + 0.4 * notes(t, [[0.1, 392], [0.22, 466], [0.34, 587], [0.48, 784]], 0.3)), // 試煉升階
  charged: sound(0.7, 0.34, (t) => notes(t, [[0, 784], [0.07, 988], [0.14, 1175], [0.21, 1568]], 0.2)),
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
  burst: sound(0.9, 0.8, (t, noise) => 0.8 * slide(t, 190, 40, 0.09) * fall(t, 0.24) + 0.5 * noise * fall(t, 0.06) + notes(t, [[0.04, 1568], [0.1, 2093], [0.16, 2637]], 0.12) * Math.min(1, (0.9 - t) / 0.1)),
  select: sound(0.09, 0.4, (t) => slide(t, 700, 980, 0.02) * fall(t, 0.022)),
};
const VARY = { shot: 0.06, shotgunShot: 0.05, smgShot: 0.07, rifleShot: 0.05, pump: 0.04, zombieHit: 0.08, poof: 0.08, claw: 0.12, saberSwing: 0.08, saberHit: 0.07, batSwing: 0.08, batHit: 0.06, heartPop: 0.1, bubblePop: 0.2 }; // 每次播放的音高隨機變化，連射才不單調

// 檔案的峰值都一樣高，依合成音的響度補正，才會維持原本的輕重。沒列的不變
export const LEVELS = {
  pump: 0.55, overheat: 0.7, claw: 5.5, down: 1.5,
  shotgunShot: 2, batSwing: 1.8, batHit: 2, finisher: 2, poof: 3, clear: 1.7, heartPop: 2, burst: 2.6, wind: 1.1,
  power_setsuna: 2.6, power_kasumi: 2.6, power_shizuku: 2.4, power_emma: 1.9, power_karin: 2.2, power_shioriko: 2.4, power_mia: 2.2, power_lanzhu: 2.2,
};

// 檔案只用其中一段（秒）：from 跳過開頭的空白，to 為結束的位置，最後 fade 秒淡出
export const CUTS = {
  claw: { from: 0.08 }, poof: { from: 0.51 }, wind: { from: 0.02, to: 2.02, fade: 0.3 },
};
function cut(context, file, { from, to = file.duration, fade = 0 }) {
  const { numberOfChannels: channels, sampleRate: rate } = file;
  const [start, end] = [from, Math.min(to, file.duration)].map((time) => Math.round(time * rate));
  const part = context.createBuffer(channels, end - start, rate);
  for (let channel = 0; channel < channels; channel++) {
    const data = part.getChannelData(channel);
    data.set(file.getChannelData(channel).subarray(start, end));
    for (let i = Math.max(0, data.length - Math.round(fade * rate)); i < data.length; i++) data[i] *= (data.length - i) / (fade * rate);
  }
  return part;
}

// 背景音樂。level 讓兩首一樣大聲，並且比音效輕；from、to 為循環的範圍（秒），跳過檔案頭尾的空白才不會斷掉
export const TRACKS = {
  menu: { level: 0.55, from: 0.42, to: 94.9 },
  select: { level: 0.74, from: 0.64, to: 104 },
};

// makeDecoder 為解碼用的 context，不必等玩家操作就能使用
export function createAudio(makeContext, makeDecoder = () => new OfflineAudioContext(1, 1, 48000)) {
  let context = null;
  let master = null;
  let buffers = null;
  let decoder = null;
  const files = new Map(); // 名稱 → 解碼後的檔案
  let volume = 1;
  const playing = [];
  const songs = new Map(); // 名稱 → 檔案內容的 Promise
  let band = null; // 音樂的總音量，不經過 limiter，槍聲才不會讓音樂忽大忽小
  let loudness = 1;
  let wanted = null; // 現在該播哪一首
  let ready = null; // 解碼好的那一首：{ name, file }。解碼後有幾十 MB，只留一首
  let tune = null; // 正在播放的：{ name, source, gain }

  const quietly = (promise) => promise?.catch?.(() => {});
  const apply = () => {
    if (!context) return;
    master.gain.value = volume * volume * LOUD; // 平方後，滑桿的感覺比較平均
    band.gain.value = loudness * loudness;
  };

  // 音樂解碼好、聲音也啟用了才開始，兩者誰先都可以
  function strikeUp() {
    if (!context || tune || !wanted || ready?.name !== wanted) return;
    const { level, from, to } = TRACKS[wanted];
    const source = context.createBufferSource();
    const gain = context.createGain();
    Object.assign(source, { buffer: ready.file, loop: true, loopStart: from, loopEnd: to });
    gain.gain.value = level;
    source.connect(gain);
    gain.connect(band);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };
    source.start(0, from);
    tune = { name: wanted, source, gain };
  }
  function fadeOut(seconds) {
    if (!tune) return;
    const { source, gain } = tune;
    const now = context.currentTime;
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + seconds);
    source.stop(now + seconds);
    tune = null;
  }

  return {
    // 改用檔案的聲音，bytes 為 Promise<ArrayBuffer>。先解碼好，第一次點擊才來得及。失敗時沿用合成的
    async load(name, bytes) {
      try {
        const data = await bytes;
        decoder ??= makeDecoder();
        const file = await decoder.decodeAudioData(data);
        files.set(name, CUTS[name] ? cut(decoder, file, CUTS[name]) : file);
      } catch {}
    },

    loadMusic(name, bytes) {
      bytes.catch(() => {});
      songs.set(name, bytes);
    },
    // 換成 name 這一首並一直循環，null 為不播。同一首不會從頭來過。seconds 為前一首淡出的時間
    async music(name, seconds = 0.5) {
      if (name === wanted) return;
      wanted = name;
      fadeOut(seconds);
      if (ready?.name !== name) ready = null;
      if (!name || !songs.has(name)) return;
      if (!ready) {
        try {
          const data = (await songs.get(name)).slice(0); // 解碼會把內容拿走，留著下次用
          if (wanted !== name) return;
          decoder ??= makeDecoder();
          const file = await decoder.decodeAudioData(data);
          if (wanted !== name) return;
          ready = { name, file };
        } catch {
          return; // 沒有音樂也能玩
        }
      }
      strikeUp();
    },
    // 正在播放的音樂，沒有則為 null
    get tune() {
      return tune?.name ?? null;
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
      band = context.createGain();
      band.connect(context.destination);
      apply();
      buffers = Object.fromEntries(
        Object.entries(SOUNDS).map(([name, { seconds, make }]) => {
          const length = Math.round(context.sampleRate * seconds);
          const buffer = context.createBuffer(1, length, context.sampleRate);
          buffer.getChannelData(0).set(make(context.sampleRate, length));
          return [name, buffer];
        }),
      );
      strikeUp();
      quietly(context.resume());
    },

    play(name) {
      if (!buffers || context.state !== 'running') return;
      while (playing.length >= MOST) playing.shift().stop();
      const source = context.createBufferSource();
      source.buffer = files.get(name) ?? buffers[name];
      source.playbackRate.value = 1 + (VARY[name] ?? 0) * (Math.random() * 2 - 1);
      const level = files.has(name) && LEVELS[name] ? context.createGain() : null;
      if (level) {
        level.gain.value = LEVELS[name];
        level.connect(master);
      }
      source.connect(level ?? master);
      source.onended = () => {
        source.disconnect();
        level?.disconnect();
        const at = playing.indexOf(source);
        if (at >= 0) playing.splice(at, 1);
      };
      playing.push(source);
      source.start();
    },

    // 停掉還在播放的音效，之後仍可播放
    stop() {
      for (const source of [...playing]) source.stop();
    },

    setVolume(value) {
      volume = value;
      apply();
    },
    setMusicVolume(value) {
      loudness = value;
      apply();
    },
    suspend: () => quietly(context?.suspend()),
    resume: () => quietly(context?.resume()),
  };
}
