import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHero } from '../src/anim/hero.js';
import { createSuit } from '../src/render/rina-suit.js';
import { load } from './real-mesh.mjs';

test('璃奈的機器人裝：遊戲裡合併成一整件，穿上時藏起原本的衣服，脫下與釋放後完全還原', { skip: !load && '沒有角色檔' }, async () => {
  const mesh = (await load('rina')).clone();
  const skin = mesh.group.children[0];
  const [plain, before] = [skin.material, []];
  mesh.group.traverse((node) => before.push(node));
  createHero(mesh).update({ x: 3, z: 2, vx: 3, vz: 0, aim: 1, state: 'active', stateTime: 1, swing: null, air: 0, cast: null }, 0.3); // 擺成別的姿勢，不影響裝甲的位置
  const suit = createSuit(mesh, { whole: true });
  const shown = () => {
    const list = [];
    mesh.group.traverseVisible((node) => node.isMesh && !before.includes(node) && node.parent?.name !== 'weapon' && list.push(node));
    return list;
  };
  assert.equal(shown().length, 0);
  suit.show(true);
  assert.equal(shown().length, 3); // 裝甲、發光的核心、板子上的臉
  assert.notEqual(skin.material, plain);
  const armor = shown().find(({ castShadow }) => castShadow);
  armor.geometry.computeBoundingBox();
  const { min, max } = armor.geometry.boundingBox;
  assert.ok(min.y > -0.1 && max.y < 15 && Math.abs(min.x + max.x) < 0.1, `${min.y} ${max.y}`); // 原始姿勢：腳到貓耳，左右對稱
  suit.show(false);
  assert.equal(shown().length, 0);
  assert.equal(skin.material, plain);
  suit.dispose();
  const left = [];
  mesh.group.traverse((node) => node.isMesh && !before.includes(node) && node.parent.name !== 'weapon' && left.push(node));
  assert.deepEqual(left, []);
});
