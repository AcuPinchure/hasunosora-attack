// 動作總表的頁面，只由 tools/sheet.mjs 開啟，不會部署。
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { decodeChar } from '../src/char-format.js';
import { CAMERA, PLAYER } from '../src/config.js';
import { createCharacterMesh } from '../src/render/character.js';

const FRAME = 1 / 120;
const RAD = Math.PI / 180;

window.drawSheet = async (model, { action, cell = 230, columns = 8, rows = 8, seconds, moveDeg = 135, eye = CAMERA.pitchDeg, fire = false, weapon = 'pistol' }) => {
  const mesh = await createCharacterMesh(decodeChar(await (await fetch(model)).arrayBuffer()));
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(cell * columns, cell * rows);
  renderer.setScissorTest(true);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c9d2e6');
  const sun = new THREE.DirectionalLight('#fff', 1.6);
  sun.position.set(2, 6, 5);
  const grid = new THREE.GridHelper(4, 8, '#8fa6d6', '#aab6d4');
  scene.add(new THREE.AmbientLight('#fff', 1.6), sun, grid, mesh.group);
  const camera = new THREE.OrthographicCamera(-0.95, 0.95, 0.95, -0.95, -20, 40);

  for (let row = 0; row < rows; row++) {
    const hero = createHero(mesh);
    hero.equip(weapon);
    const aim = (row / rows) * Math.PI * 2;
    const moving = action === 'run';
    const speed = moving ? PLAYER.speed : 0;
    const player = {
      x: 0, z: 0, aim, state: 'active', stateTime: 1,
      vx: Math.sin(moveDeg * RAD) * speed, vz: Math.cos(moveDeg * RAD) * speed,
    };
    let clock = 0;
    const act = ['spawn', 'down', 'cheer'].includes(action);
    const warm = act ? 0 : 90;
    const span = Math.round((seconds ?? (moving ? 0.275 : 1)) / FRAME);
    for (let i = 0; i < warm; i++) step();
    if (act) Object.assign(player, { state: action, stateTime: 0 });
    if (action === 'hurt') hero.hurt();
    let done = 0;
    for (let column = 0; column < columns; column++) {
      for (; done < (column * span) / columns; done++) step();
      if (done === 0) step();
      camera.position.set(player.x, 0.55, player.z);
      const [p, y] = [eye * RAD, CAMERA.yawDeg * RAD];
      camera.position.add(new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(10));
      camera.lookAt(player.x, 0.55, player.z);
      grid.position.set(Math.round(player.x * 2) / 2, 0, Math.round(player.z * 2) / 2);
      renderer.setViewport(column * cell, (rows - 1 - row) * cell, cell, cell);
      renderer.setScissor(column * cell, (rows - 1 - row) * cell, cell, cell);
      renderer.render(scene, camera);
    }
    function step() {
      if (fire && clock++ % 20 === 0) hero.kick(weapon === 'pistol' && clock % 40 === 1 ? 'L' : 'R');
      player.x += player.vx * FRAME;
      player.z += player.vz * FRAME;
      player.stateTime += FRAME;
      hero.update(player, FRAME);
    }
  }
  return renderer.domElement.toDataURL('image/png');
};
