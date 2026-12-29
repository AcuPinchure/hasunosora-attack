import { test } from 'node:test';
import assert from 'node:assert/strict';
import { POWERS } from '../src/config.js';
import { createAudio, LEVELS, SOUNDS } from '../src/audio.js';

// 假的 AudioContext：記錄正在播放的聲音
function fake() {
  const context = {
    sampleRate: 8000, currentTime: 0, state: 'suspended', destination: {}, live: new Set(), started: 0, gains: [],
    resume() { this.state = 'running'; return Promise.resolve(); },
    suspend() { this.state = 'suspended'; return Promise.resolve(); },
    createBuffer: (channels, length, rate) => ({ duration: length / rate, data: new Float32Array(length), getChannelData() { return this.data; } }),
    createGain() { const node = { gain: { value: 1 }, connect() {}, disconnect() {} }; this.gains.push(node); return node; },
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
    for (const name of ['shot', 'pump', 'zombieHit', 'zombieDie']) audio.play(name);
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
    for (const name of ['smgShot', 'pump', 'zombieHit', 'zombieDie', 'poof']) audio.play(name);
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
  assert.deepEqual(Object.keys(SOUNDS).sort(), ['batHit', 'batSwing', 'select', 'claw', 'clear', 'down', 'finisher', 'hurt', 'overheat', 'poof', 'pump', 'rifleShot', 'saberHit', 'saberSwing', 'shot', 'shotgunShot', 'smgShot', 'zombieDie', 'zombieHit', 'charged', 'stage', 'wind', 'heartPop', 'bubblePop', 'burst', ...powers].sort());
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

test('load：解碼後改播檔案的聲音，不論在解鎖之前或之後取得', async () => {
  for (const early of [true, false]) {
    const context = fake();
    const file = { duration: 1 };
    context.decodeAudioData = async (bytes) => (assert.equal(bytes.byteLength, 4), file);
    const heard = [];
    const make = context.createBufferSource;
    context.createBufferSource = () => { const source = make.call(context); const { start } = source; source.start = function () { heard.push(this.buffer); start.call(this); }; return source; };
    const audio = createAudio(() => context);
    if (early) audio.load('select', Promise.resolve(new ArrayBuffer(4)));
    audio.unlock();
    if (!early) audio.load('select', Promise.resolve(new ArrayBuffer(4)));
    audio.play('select');
    assert.notEqual(heard[0], file, '還沒解碼完，先用合成的');
    await new Promise(setImmediate);
    audio.play('select');
    assert.equal(heard[1], file);
  }
});

test('load：下載或解碼失敗時沿用合成的聲音', async () => {
  for (const [bytes, decode] of [[Promise.reject(new Error('404')), async () => ({})], [Promise.resolve(new ArrayBuffer(4)), () => Promise.reject(new Error('壞掉'))]]) {
    const context = fake();
    context.decodeAudioData = decode;
    const audio = createAudio(() => context);
    audio.load('select', bytes);
    audio.unlock();
    await new Promise(setImmediate);
    audio.play('select');
    assert.equal(context.started, 1);
  }
});

test('檔案的音量依 LEVELS 補正，合成的不受影響', async () => {
  const context = fake();
  context.decodeAudioData = async () => ({ duration: 1 });
  const audio = createAudio(() => context);
  audio.unlock();
  audio.play('zombieDie');
  assert.equal(context.gains.length, 1, '合成的直接接到主音量');
  audio.load('zombieDie', Promise.resolve(new ArrayBuffer(4)));
  await new Promise(setImmediate);
  audio.play('zombieDie');
  assert.equal(context.gains.length, 2);
  assert.equal(context.gains[1].gain.value, LEVELS.zombieDie);
  for (const name of Object.keys(LEVELS)) assert.ok(name in SOUNDS, name);
});
