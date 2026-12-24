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

export const SOUNDS = {
  // 短而清脆：一瞬間的噪音，加上往下滑的低音作為力道
  shot: sound(0.14, 0.85, (t, noise) => 0.75 * noise * fall(t, 0.016) + 0.75 * slide(t, 760, 130, 0.022) * fall(t, 0.038) + 0.18 * noise * fall(t, 0.05)),
  shell: sound(0.16, 0.16, (t) => (tone(t, 4300) + 0.6 * tone(t, 6100)) * (t < 0.07 ? fall(t, 0.02) : 0.6 * fall(t - 0.07, 0.018))),
  hit: sound(0.16, 0.6, (t, noise) => 0.45 * noise * fall(t, 0.008) + 0.7 * (tone(t, 1180) + 0.5 * tone(t, 1770)) * fall(t, 0.035)),
  targetDown: sound(0.42, 0.6, (t, noise) => 0.7 * slide(t, 420, 110, 0.07) * fall(t, 0.09) + 0.4 * noise * fall(t, 0.02) + (t > 0.2 ? 0.5 * noise * fall(t - 0.2, 0.03) + 0.5 * tone(t - 0.2, 150) * fall(t - 0.2, 0.05) : 0)),
  hurt: sound(0.24, 0.55, (t) => slide(t, 620, 240, 0.08) * fall(t, 0.09) + 0.3 * Math.sign(tone(t, 180)) * fall(t, 0.05)),
  down: sound(0.95, 0.45, (t) => notes(t, [[0, 523], [0.17, 440], [0.34, 349], [0.52, 262]], 0.16)),
  clear: sound(1.3, 0.38, (t) => notes(t, [[0, 523], [0.11, 659], [0.22, 784], [0.36, 1047], [0.36, 1319]], 0.26)),
  button: sound(0.09, 0.4, (t) => slide(t, 700, 980, 0.02) * fall(t, 0.022)),
};
const VARY = { shot: 0.06, shell: 0.12, hit: 0.05 }; // 每次播放的音高隨機變化，連射才不單調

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
