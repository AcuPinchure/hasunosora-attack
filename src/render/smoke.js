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
    // 殭屍出現時腳邊的一點煙
    hint({ x, y, z }) {
      for (let i = 0; i < 5; i++) {
        const angle = ((i + Math.random() * 0.5) / 5) * Math.PI * 2;
        from.set(x + Math.sin(angle) * 0.15, y, z + Math.cos(angle) * 0.15);
        speed.set(Math.sin(angle) * 0.8, 0.35, Math.cos(angle) * 0.8);
        balls.add({ at: from, speed, life: 0.45 + Math.random() * 0.2, size: 0.1 + Math.random() * 0.05 });
      }
    },
    // 槍口冒出的一小縷煙
    wisp({ x, y, z }) {
      from.set(x, y, z);
      speed.set((Math.random() - 0.5) * 0.3, 1.3 + Math.random() * 0.5, (Math.random() - 0.5) * 0.3);
      balls.add({ at: from, speed, life: 0.5 + Math.random() * 0.2, size: 0.045 + Math.random() * 0.03 });
    },
    // 霰彈槍開火：一小團煙往前噴
    cough({ x, y, z }, heading) {
      for (let i = 0; i < 6; i++) {
        const [way, pace] = [heading + (Math.random() - 0.5) * 0.9, 1 + i * 0.7];
        from.set(x, y, z);
        speed.set(Math.sin(way) * pace, 0.4 + Math.random() * 0.4, Math.cos(way) * pace);
        balls.add({ at: from, speed, life: 0.35 + Math.random() * 0.25, size: 0.06 + Math.random() * 0.05 });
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
