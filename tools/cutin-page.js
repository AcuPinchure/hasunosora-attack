// 發動動畫總表的頁面，只由 tools/sheet.mjs 開啟，不會部署。每列一位，由左到右是秒數。
import * as THREE from 'three';
import { decodeChar } from '../src/char-format.js';
import { COLORS } from '../src/config.js';
import { createCharacterMesh } from '../src/render/character.js';
import { createCutin } from '../src/render/cutin.js';

window.drawCutins = async (heroes, { times = [0.3, 0.72, 1.0, 1.12, 1.4, 2.1], width = 480, height = 270 } = {}) => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  document.body.append(renderer.domElement);
  const sheet = Object.assign(document.createElement('canvas'), { width: width * times.length, height: height * heroes.length });
  const paper = sheet.getContext('2d');
  for (const [row, { id, url }] of heroes.entries()) {
    const mesh = await createCharacterMesh(decodeChar(await (await fetch(url)).arrayBuffer()));
    const cutin = createCutin(renderer, mesh, { id, color: COLORS[id] });
    cutin.start();
    for (const [column, at] of times.entries()) {
      while (cutin.time < at) cutin.update(1 / 60);
      cutin.render();
      paper.filter = cutin.neon ? 'none' : 'grayscale(1)';
      paper.drawImage(renderer.domElement, column * width, row * height);
    }
    cutin.dispose();
    mesh.dispose();
  }
  return sheet.toDataURL('image/jpeg', 0.9);
};
