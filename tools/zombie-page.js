// 殭屍動作總表的頁面，只由 tools/sheet.mjs 開啟，不會部署。
import * as THREE from 'three';
import { createZombieActor } from '../src/anim/zombie.js';
import { decodeChar } from '../src/char-format.js';
import { CAMERA, ZOMBIE } from '../src/config.js';
import { createCharacterMesh } from '../src/render/character.js';

const FRAME = 1 / 120;
const RAD = Math.PI / 180;
const LENGTH = { walk: 0.52, idle: 1, attack: ZOMBIE.claw, stagger: ZOMBIE.stagger, dying: ZOMBIE.fall, launched: ZOMBIE.flight + 0.3 };

// models 為檔案清單；每列一隻與一個朝向，由左到右是時間
window.drawZombies = async (models, { state = 'walk', cell = 230, columns = 8, headings = [45], times, zoom = 0.95, eye = CAMERA.pitchDeg, seed = 0.3 }) => {
  const rows = models.length * headings.length;
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(cell * columns, cell * rows);
  renderer.setScissorTest(true);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c9d2e6');
  const sun = new THREE.DirectionalLight('#fff', 1.6);
  sun.position.set(2, 6, 5);
  scene.add(new THREE.AmbientLight('#fff', 1.6), sun, new THREE.GridHelper(20, 40, '#8fa6d6', '#aab6d4'));
  const camera = new THREE.OrthographicCamera(-zoom, zoom, zoom, -zoom, -20, 40);
  let row = 0;
  for (const model of models) {
    const mesh = await createCharacterMesh(decodeChar(await (await fetch(model)).arrayBuffer()));
    scene.add(mesh.group);
    for (const degrees of headings) {
      const actor = createZombieActor(mesh);
      const zombie = { id: 0, seed: (seed + row * 0.17) % 1, x: 0, z: 0, heading: degrees * RAD, state: 'walk', stateTime: 0, launched: false };
      actor.bind(zombie);
      const walk = () => {
        zombie.x += Math.sin(zombie.heading) * ZOMBIE.speed * FRAME;
        zombie.z += Math.cos(zombie.heading) * ZOMBIE.speed * FRAME;
      };
      const step = () => {
        if (zombie.state === 'walk') walk();
        zombie.stateTime += FRAME;
        actor.update(zombie, FRAME);
      };
      for (let i = 0; i < 90; i++) step();
      actor.hit(zombie.heading + Math.PI);
      const launched = state === 'launched';
      Object.assign(zombie, { state: launched ? 'dying' : state, stateTime: 0, launched });
      let done = 0;
      for (let column = 0; column < columns; column++) {
        const until = (times?.[column] ?? ((column + 1) * LENGTH[state]) / columns) / FRAME;
        for (; done < until; done++) step();
        const [p, y] = [eye * RAD, CAMERA.yawDeg * RAD];
        camera.position.set(zombie.x, 0.5, zombie.z).add(new THREE.Vector3(Math.sin(y) * Math.cos(p), Math.sin(p), Math.cos(y) * Math.cos(p)).multiplyScalar(10));
        camera.lookAt(zombie.x, 0.5, zombie.z);
        for (const set of ['setViewport', 'setScissor']) renderer[set](column * cell, (rows - 1 - row) * cell, cell, cell);
        renderer.render(scene, camera);
      }
      row++;
    }
    scene.remove(mesh.group);
  }
  return renderer.domElement.toDataURL('image/png');
};
