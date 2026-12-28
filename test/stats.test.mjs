import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_IDS } from '../src/config.js';
import { statsOf } from '../src/sim/stats.js';

const EXPECTED = {
  damage: [34, 100, 34, 50, 100, 50],
  rate: [240, 60, 342, 254, 60, 60],
  knock: [0, 0, 0, 0, 0, 3],
  reach: [8, 4.5, 8, 8, 1.6, 2.1],
};

test('武器屬性與實際的規則一致', () => {
  for (const [key, values] of Object.entries(EXPECTED))
    WEAPON_IDS.forEach((id, i) => assert.ok(Math.abs(statsOf(id)[key].value - values[i]) <= (key === 'rate' ? 3 : 0), `${id} ${key} ${statsOf(id)[key].value}`));
});

test('長條的長度在 0 到 1 之間，最好的那一把是滿的', () => {
  for (const key of Object.keys(EXPECTED)) {
    const shares = WEAPON_IDS.map((id) => statsOf(id)[key].share);
    assert.ok(shares.every((share) => share >= 0 && share <= 1), key);
    assert.equal(Math.max(...shares), 1, key);
  }
  assert.equal(statsOf('smg').rate.share, 1);
  assert.ok(Math.abs(statsOf('pistol').damage.share - 0.34) < 1e-9);
});

test('滿格的數值不受這一把影響，0 的也讀得出是 3 裡面的 0', () => {
  assert.deepEqual(WEAPON_IDS.map((id) => statsOf(id).knock.best), Array(6).fill(3));
});
