// 殭屍化煙：一團白色、圓滾滾的卡通煙，往外冒出後縮小消失。
import * as THREE from 'three';
import { createSwarm } from './effects.js';
import { toon } from './toon.js';

const MOST = 160;
const PUFF = 10; // 一團有幾顆

export function createSmoke(scene) {
  const material = toon({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.28 });
  const balls = createSwarm(scene, new THREE.IcosahedronGeometry(1, 2), material, MOST);
  const from = new THREE.Vector3();
  const speed = new THREE.Vector3();

  const smoke = {
    puff({ x, y, z }, size) {
      const start = Math.random() * Math.PI * 2;
      for (let i = 0; i < PUFF; i++) {
        // 前兩顆在中間，比較大；其餘圍成一圈往外冒
        const inner = i < 2;
        const angle = start + (i / (PUFF - 2)) * Math.PI * 2 + Math.random() * 0.4;
        const out = (inner ? 0.05 : 0.16 + Math.random() * 0.12) * size;
        const pace = (inner ? 0.1 : 0.9 + Math.random() * 0.7) * size;
        from.set(x + Math.sin(angle) * out, y + (Math.random() - 0.3) * 0.2 * size, z + Math.cos(angle) * out);
        speed.set(Math.sin(angle) * pace, (0.5 + Math.random() * 0.7) * size, Math.cos(angle) * pace);
        balls.add({ at: from, speed, life: 0.5 + Math.random() * 0.3, size: (inner ? 0.32 : 0.15 + Math.random() * 0.1) * size });
      }
    },
    update(dt) {
      balls.update(dt, (item, age, step) => {
        item.speed.multiplyScalar(Math.exp(-4 * step));
        item.at.addScaledVector(item.speed, step);
        return item.size * (age < 0.2 ? 0.4 + 3 * age : 1 - ((age - 0.2) / 0.8) ** 2);
      });
    },
    reset: () => smoke.update(10),
    alive: balls.alive,
  };
  return smoke;
}
