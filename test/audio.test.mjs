import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWERS } from '../src/config.js';
import { createAudio, CUTS, LEVELS, SOUNDS, TRACKS } from '../src/audio.js';

// 假的 AudioContext：記錄正在播放的聲音
function fake() {
  const context = {
    sampleRate: 8000, currentTime: 0, state: 'suspended', destination: {}, live: new Set(), started: 0, gains: [],
    resume() { this.state = 'running'; return Promise.resolve(); },
    suspend() { this.state = 'suspended'; return Promise.resolve(); },
    createBuffer: (channels, length, rate) => ({ duration: length / rate, data: new Float32Array(length), getChannelData() { return this.data; } }),
    createGain() { const node = { gain: { value: 1, setValueAtTime() {}, linearRampToValueAtTime(value, time) { Object.assign(this, { value, time }); } }, connect() {}, disconnect() {} }; this.gains.push(node); return node; },
    createDynamicsCompressor: () => ({ connect() {} }),
    createBufferSource() {
      const context = this;
      return { playbackRate: { value: 1 }, connect() {}, disconnect() {}, start() { context.live.add(this); context.started++; this.end = context.currentTime + this.buffer.duration / this.playbackRate.value; }, stop() { context.live.delete(this); this.onended?.(); } };
    },
    advance(dt) { this.currentTime += dt; for (const s of [...this.live]) if (s.end <= this.currentTime) { this.live.delete(s); s.onended?.(); } },
  };
  return context;
}

test('unlock 之前 play 不丟出例外也不排隊', () => {
  const context = fake();
  const audio = createAudio(() => context);
  audio.play('shot');
  audio.unlock();
  assert.equal(context.started, 0);
  audio.play('shot');
  assert.equal(context.started, 1);
});

test('每秒 8 發持續 10 秒，同時存在的聲音不超過 24 個', () => {
  const context = fake();
  const audio = createAudio(() => context);
  audio.unlock();
  let most = 0;
  for (let i = 0; i < 80; i++) {
    for (const name of ['shot', 'pump', 'zombieHit', 'poof']) audio.play(name);
    most = Math.max(most, context.live.size);
    context.advance(1 / 8);
  }
  assert.ok(most <= 24, `${most}`);
  assert.ok(context.started > 200);
});

test('衝鋒槍每秒 10 發持續 5 秒，每發都打中：聲音不超過 24 個', () => {
  const context = fake();
  const audio = createAudio(() => context);
  audio.unlock();
  let most = 0;
  for (let i = 0; i < 50; i++) {
    for (const name of ['smgShot', 'pump', 'zombieHit', 'claw', 'poof']) audio.play(name);
    most = Math.max(most, context.live.size);
    context.advance(1 / 10);
  }
  assert.ok(most <= 24, `${most}`);
});

test('每種聲音都算得出來：有聲音、不爆音、結尾歸零', () => {
  for (const [name, { seconds, make }] of Object.entries(SOUNDS)) {
    const data = make(8000, Math.round(8000 * seconds));
    const peak = data.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
    assert.ok(peak > 0.1 && peak <= 1, `${name} ${peak}`);
    assert.ok(Math.abs(data.at(-1)) < 0.02, name);
  }
  const powers = Object.keys(POWERS).map((id) => `power_${id}`);
  assert.deepEqual(Object.keys(SOUNDS).sort(), ['batHit', 'batSwing', 'select', 'claw', 'clear', 'down', 'finisher', 'hurt', 'overheat', 'poof', 'pump', 'rifleShot', 'saberHit', 'saberSwing', 'shot', 'shotgunShot', 'smgShot', 'zombieHit', 'charged', 'stage', 'wind', 'heartPop', 'bubblePop', 'burst', ...powers].sort());
  assert.ok(SOUNDS.shot.seconds <= 0.2);
});

test('音量 0 時主音量為 0；解鎖前設定的音量也有效', () => {
  const context = fake();
  const audio = createAudio(() => context);
  audio.setVolume(0);
  audio.unlock();
  assert.equal(context.gains[0].gain.value, 0);
  audio.setVolume(1);
  assert.ok(context.gains[0].gain.value > 0);
});

test('沒有 AudioContext 時全部無作用', () => {
  const audio = createAudio(() => { throw new Error('不支援'); });
  audio.unlock();
  audio.play('shot');
  audio.setVolume(0.5);
  audio.suspend();
  audio.resume();
});

test('stop 會停掉正在播放的聲音，之後仍可播放', () => {
  const context = fake();
  const audio = createAudio(() => context);
  audio.unlock();
  audio.play('clear');
  audio.play('shot');
  audio.stop();
  assert.equal(context.live.size, 0);
  audio.play('select');
  assert.equal(context.live.size, 1);
});

// 解碼用的，不必等玩家操作
const decoder = (decode) => () => ({ sampleRate: 1000, decodeAudioData: decode, createBuffer: fakeBuffer });
const fakeBuffer = (channels, length, rate) => {
  const data = Array.from({ length: channels }, () => new Float32Array(length));
  return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: (channel) => data[channel] };
};
const listen = (context) => {
  const heard = [];
  const make = context.createBufferSource;
  context.createBufferSource = () => {
    const source = make.call(context);
    const { start } = source;
    source.start = function () { heard.push(this.buffer); start.call(this); };
    return source;
  };
  return heard;
};

test('load：啟用聲音之前就先解碼，第一次點擊就是檔案的聲音', async () => {
  const context = fake();
  const heard = listen(context);
  const file = { duration: 1 };
  const audio = createAudio(() => context, decoder(async (bytes) => (assert.equal(bytes.byteLength, 4), file)));
  await audio.load('select', Promise.resolve(new ArrayBuffer(4)));
  audio.unlock();
  audio.play('select');
  assert.deepEqual(heard, [file]);
});

test('load：還沒下載完時先用合成的，完成後改播檔案', async () => {
  const context = fake();
  const heard = listen(context);
  const file = { duration: 1 };
  const audio = createAudio(() => context, decoder(async () => file));
  audio.unlock();
  const ready = audio.load('select', Promise.resolve(new ArrayBuffer(4)));
  audio.play('select');
  assert.notEqual(heard[0], file);
  await ready;
  audio.play('select');
  assert.equal(heard[1], file);
});

test('load：下載或解碼失敗時沿用合成的聲音', async () => {
  for (const [bytes, decode] of [[Promise.reject(new Error('404')), async () => ({})], [Promise.resolve(new ArrayBuffer(4)), () => Promise.reject(new Error('壞掉'))]]) {
    const context = fake();
    const audio = createAudio(() => context, decoder(decode));
    await audio.load('select', bytes);
    audio.unlock();
    audio.play('select');
    assert.equal(context.started, 1);
  }
});

test('檔案的音量依 LEVELS 補正，合成的不受影響', async () => {
  const context = fake();
  const audio = createAudio(() => context, decoder(async () => ({ duration: 1 })));
  audio.unlock();
  const before = context.gains.length;
  audio.play('pump');
  assert.equal(context.gains.length, before, '合成的直接接到主音量');
  await audio.load('pump', Promise.resolve(new ArrayBuffer(4)));
  audio.play('pump');
  assert.equal(context.gains.length, before + 1);
  assert.equal(context.gains.at(-1).gain.value, LEVELS.pump);
  for (const name of [...Object.keys(LEVELS), ...Object.keys(CUTS)]) assert.ok(name in SOUNDS, name);
});

test('依 CUTS 裁掉開頭的空白與過長的結尾，兩個聲道都保留', async () => {
  const context = fake();
  const heard = listen(context);
  const file = fakeBuffer(2, 4000, 1000);
  for (const channel of [0, 1]) file.getChannelData(channel).fill(channel + 1);
  const audio = createAudio(() => context, decoder(async () => file));
  for (const name of ['poof', 'wind']) await audio.load(name, Promise.resolve(new ArrayBuffer(4)));
  audio.unlock();
  for (const name of ['poof', 'wind']) audio.play(name);
  const [poof, wind] = heard;
  assert.equal(poof.length, 4000 - CUTS.poof.from * 1000);
  assert.equal(wind.duration, 2);
  for (const channel of [0, 1]) {
    const data = wind.getChannelData(channel);
    assert.equal(data[1000], channel + 1);
    assert.ok(data[1999] < 0.02, '結尾淡出');
  }
});

// 音樂：記錄每一次開始與停止
function jukebox({ fail = [] } = {}) {
  const context = fake();
  const log = [];
  context.createBufferSource = () => ({ connect() {}, disconnect() {}, start(at, from) { log.push(['start', this.buffer.name, this.loop, this.loopStart, this.loopEnd, from]); }, stop(at) { log.push(['stop', this.buffer.name, at]); } });
  const audio = createAudio(() => context, decoder(async (bytes) => ({ name: bytes.byteLength === 1 ? 'menu' : 'select' })));
  for (const [i, name] of ['menu', 'select'].entries()) audio.loadMusic(name, fail.includes(name) ? Promise.reject(new Error('404')) : Promise.resolve(new ArrayBuffer(i + 1)));
  return { audio, context, log };
}
const begun = (name) => ['start', name, true, TRACKS[name].from, TRACKS[name].to, TRACKS[name].from];

test('音樂：啟用聲音之後才開始，跳過頭尾的空白一直循環', async () => {
  const { audio, log } = jukebox();
  await audio.music('menu');
  assert.deepEqual([log, audio.tune], [[], null]);
  audio.unlock();
  assert.deepEqual([log, audio.tune], [[begun('menu')], 'menu']);
  audio.stop(); // 只停音效
  await audio.music('menu');
  assert.deepEqual(log, [begun('menu')], '同一首不會從頭來過');
});

test('音樂：換首時前一首淡出；換回來能再播；快速切換只播最後一首', async () => {
  const { audio, log } = jukebox();
  audio.unlock();
  await audio.music('menu');
  await audio.music('select');
  assert.deepEqual(log.splice(0), [begun('menu'), ['stop', 'menu', 0.5], begun('select')]);
  await audio.music(null, 1);
  assert.deepEqual([log.splice(0), audio.tune], [[['stop', 'select', 1]], null]);
  await Promise.all([audio.music('menu'), audio.music('select'), audio.music('menu')]);
  assert.deepEqual(log, [begun('menu')]);
});

test('音樂：音量與音效分開；下載失敗時安靜地玩', async () => {
  const { audio, context, log } = jukebox({ fail: ['menu'] });
  audio.setMusicVolume(0.5);
  audio.unlock();
  const [effects, music] = context.gains;
  assert.equal(music.gain.value, 0.25);
  audio.setVolume(0);
  assert.deepEqual([effects.gain.value, music.gain.value], [0, 0.25]);
  audio.setMusicVolume(0);
  assert.equal(music.gain.value, 0);
  await audio.music('menu');
  assert.deepEqual(log, []);
  await audio.music('select');
  assert.equal(audio.tune, 'select');
});
