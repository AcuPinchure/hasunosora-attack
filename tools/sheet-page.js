// 動作總表的頁面，只由 tools/sheet.mjs 開啟，不會部署。
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { decodeChar } from '../src/char-format.js';
import { CAMERA, MELEE, PLAYER } from '../src/config.js';
import { createCharacterMesh } from '../src/render/character.js';

const FRAME = 1 / 120;
const RAD = Math.PI / 180;

window.drawSheet = async (model, { action, cell = 230, columns = 8, rows = 8, seconds, moveDeg = 135, eye = CAMERA.pitchDeg, fire = false, weapon = 'pistol', step: strike = 1, times, zoom = 0.95 }) => {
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
  const camera = new THREE.OrthographicCamera(-zoom, zoom, zoom, -zoom, -20, 40);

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
    const span = Math.round((seconds ?? (moving ? 0.275 : action === 'swing' ? [0.5, 0.5, 0.9][strike - 1] : 1)) / FRAME);
    for (let i = 0; i < warm; i++) step();
    if (act) Object.assign(player, { state: action, stateTime: 0 });
    if (action === 'hurt') hero.hurt();
    // 由第一擊開始連續打到要看的那一擊
    if (action === 'swing')
      for (let n = 1; n <= strike; n++) {
        player.swing = { step: n, time: 0, heading: aim };
        if (n < strike) for (let i = 0; i < 0.5 / FRAME; i++) step();
      }
    let done = 0;
    for (let column = 0; column < columns; column++) {
      for (; done < (times ? times[column] / FRAME : (column * span) / columns); done++) step();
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
      if (player.swing && (player.swing.time += FRAME) >= MELEE.shown[player.swing.step - 1]) player.swing = null;
      hero.update(player, FRAME);
    }
  }
  return renderer.domElement.toDataURL('image/png');
};
