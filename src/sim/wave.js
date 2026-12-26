// 殭屍從哪裡、什麼時候出現：開場一次一群，之後一隻一隻由場地邊緣補上。
import { WAVE, ZOMBIE } from '../config.js';

const EDGE = 0.4; // 離牆多遠
const TRIES = 6; // 場邊試幾個位置，取離步夢最近的，不必等太久

export function createWave({ random }) {
  let opened = false;
  let wait = 0;

  // 在離步夢 7 到 9.5 單位的地方散開；超出場地的重抽
  function opening({ player, arena }) {
    const spots = [];
    for (let tries = 0; spots.length < WAVE.first; tries++) {
      const angle = random() * 2 * Math.PI;
      const distance = WAVE.firstDistance + random() * (2.5 + tries * 0.02);
      const at = { x: player.x + Math.sin(angle) * distance, z: player.z + Math.cos(angle) * distance };
      const kept = arena.confine(at.x, at.z, ZOMBIE.radius);
      if (kept.x !== at.x || kept.z !== at.z) continue;
      if (spots.every((other) => Math.hypot(other.x - at.x, other.z - at.z) >= 1.2)) spots.push(at);
    }
    return spots;
  }

  function edge({ player, arena }) {
    const limit = arena.half - EDGE;
    let best = null;
    for (let tries = 0; tries < TRIES || !best; tries++) {
      const along = (random() * 2 - 1) * limit;
      const side = random() < 0.5 ? -limit : limit;
      const at = random() < 0.5 ? { x: along, z: side } : { x: side, z: along };
      const distance = Math.hypot(at.x - player.x, at.z - player.z);
      if (distance >= WAVE.distance && (!best || distance < best.distance)) best = { at, distance };
    }
    return best.at;
  }

  return {
    // 回傳這一步要出現的位置。alive 為場上活著的數量，every 為幾秒一隻，most 為同時最多幾隻
    step(dt, { alive, every = WAVE.every, most = WAVE.most, ...place }) {
      wait -= dt;
      if (!opened) {
        opened = true;
        wait = every;
        return opening(place);
      }
      if (wait > 1e-9 || alive >= most) return [];
      wait = every;
      return [edge(place)];
    },
    restart() {
      opened = false;
    },
  };
}
