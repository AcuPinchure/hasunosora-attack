import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFlow, escapeAction } from '../src/flow.js';

// 依序送出動作，回傳最後的畫面
function after(...actions) {
  const flow = createFlow();
  for (const action of actions) flow.send(action);
  return flow;
}
const LEVEL = ['loaded', 'start', 'play', 'choose', 'depart'];

test('載入：成功進標題，失敗可以重試', () => {
  assert.equal(after().screen, 'loading');
  assert.equal(after('loaded').screen, 'title');
  assert.equal(after('failed').screen, 'error');
  assert.equal(after('failed', 'retryLoad').screen, 'loading');
  assert.equal(after('failed', 'retryLoad', 'loaded').screen, 'title');
});

test('標題 → 選關 → 遊玩；返回回到標題', () => {
  assert.equal(after('loaded', 'start').screen, 'levels');
  assert.equal(after(...LEVEL).screen, 'playing');
  assert.equal(after('loaded', 'start', 'back').screen, 'title');
  assert.equal(after('loaded', 'openCredits').screen, 'credits');
  assert.equal(after('loaded', 'openCredits', 'back').screen, 'title');
});

test('選關 → 選角色 → 選武器 → 出發；返回一次退一步', () => {
  const steps = ['loaded', 'start', 'play', 'choose'];
  assert.equal(after(...steps.slice(0, 3)).screen, 'characters');
  assert.equal(after(...steps).screen, 'weapons');
  assert.equal(after(...steps, 'back').screen, 'characters');
  assert.equal(after(...steps, 'back', 'back').screen, 'levels');
  assert.equal(after(...steps, 'back', 'choose', 'back', 'back', 'back').screen, 'title');
});

test('由暫停、倒下、過關的選單換角色：接著選武器，返回一次退一步', () => {
  for (const [action, screen] of [['pause', 'paused'], ['downShown', 'downed'], ['clearShown', 'cleared']]) {
    const steps = [...LEVEL, action, 'changeCharacter'];
    assert.equal(after(...steps).screen, 'characters');
    assert.equal(after(...steps, 'back').screen, screen);
    assert.equal(after(...steps, 'choose', 'back', 'back').screen, screen);
    assert.equal(after(...steps, 'choose', 'depart').screen, 'playing');
  }
});

test('由暫停、倒下、過關的選單換武器：返回回到原選單，出發就開始', () => {
  for (const [action, screen] of [['pause', 'paused'], ['downShown', 'downed'], ['clearShown', 'cleared']]) {
    assert.equal(after(...LEVEL, action, 'changeWeapon').screen, 'weapons');
    assert.equal(after(...LEVEL, action, 'changeWeapon', 'back').screen, screen);
    assert.equal(after(...LEVEL, action, 'changeWeapon', 'depart').screen, 'playing');
  }
  // 開過設定之後也不會弄混
  assert.equal(after(...LEVEL, 'pause', 'openSettings', 'back', 'changeWeapon', 'back', 'openSettings', 'back').screen, 'paused');
});

test('設定的返回會回到開啟它的畫面', () => {
  assert.equal(after('loaded', 'openSettings', 'back').screen, 'title');
  assert.equal(after(...LEVEL, 'pause', 'openSettings').screen, 'settings');
  assert.equal(after(...LEVEL, 'pause', 'openSettings', 'back').screen, 'paused');
});

test('暫停只在遊玩時有效；暫停後可以繼續、重來或選關', () => {
  assert.equal(after('loaded', 'pause').screen, 'title');
  assert.equal(after(...LEVEL, 'pause').screen, 'paused');
  assert.equal(after(...LEVEL, 'pause', 'pause').screen, 'paused');
  for (const [action, screen] of [['resume', 'playing'], ['restart', 'playing'], ['toLevels', 'levels']])
    assert.equal(after(...LEVEL, 'pause', action).screen, screen);
});

test('過關後可以留下來或選關；倒下後可以重來或選關', () => {
  assert.equal(after(...LEVEL, 'clearShown').screen, 'cleared');
  assert.equal(after(...LEVEL, 'clearShown', 'keepPlaying').screen, 'playing');
  assert.equal(after(...LEVEL, 'clearShown', 'toLevels').screen, 'levels');
  assert.equal(after(...LEVEL, 'downShown').screen, 'downed');
  assert.equal(after(...LEVEL, 'downShown', 'restart').screen, 'playing');
  assert.equal(after(...LEVEL, 'downShown', 'toLevels').screen, 'levels');
});

test('clearShown 與 downShown 在暫停時不會跳出畫面', () => {
  assert.equal(after(...LEVEL, 'pause', 'clearShown').screen, 'paused');
  assert.equal(after(...LEVEL, 'pause', 'downShown').screen, 'paused');
});

test('不合法的動作不改變狀態，也不通知', () => {
  const flow = after('loaded');
  const told = [];
  flow.onChange((change) => told.push(change));
  flow.send('resume');
  flow.send('沒有這個');
  flow.send('toString');
  assert.equal(flow.screen, 'title');
  assert.deepEqual(told, []);
  flow.send('start');
  assert.deepEqual(told, [{ screen: 'levels', from: 'title', action: 'start', payload: undefined }]);
});

test('Esc 依畫面暫停、繼續或返回', () => {
  const expected = { playing: 'pause', paused: 'resume', settings: 'back', levels: 'back', characters: 'back', weapons: 'back', credits: 'back' };
  for (const screen of ['loading', 'error', 'title', 'cleared', 'downed', ...Object.keys(expected)])
    assert.equal(escapeAction(screen), expected[screen]);
});
