// 攻擊打中誰：直線飛行的子彈、霰彈槍的扇形、近戰的揮擊與前衝。
// 只需要敵人有 { id, x, z, r, hp }，reach 為算打中的半徑，沒有就用 r。血量大於 0 的才會被打中。受傷的結果由 strike 決定。
import { MELEE, PLAYER, WEAPON, WEAPONS } from '../config.js';
import { wrap } from '../math.js';

const RAD = Math.PI / 180;
const TOUCHING = 0.35; // 空隙小於這個距離就算貼身，只要在前方就打得到

// 線段 from → to 最先碰到圓的比例 0..1，沒有碰到則為 null
export function sweep(from, to, { x, z, r }) {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const [fx, fz] = [from.x - x, from.z - z];
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  const b = fx * dx + fz * dz;
  const inside = b * b - a * c;
  if (a === 0 || b >= 0 || inside < 0) return null;
  const t = (-b - Math.sqrt(inside)) / a;
  return t <= 1 ? t : null;
}

// enemies() 回傳目前的敵人，strike(enemy, { damage, heading, knock, launch, step }) 讓牠受傷
export function createAttacks({ id, spec = WEAPONS[id], arena, player, enemies, strike, emit, firstId = 0, random = Math.random }) {
  const bullets = [];
  let mine = null; // 由這把武器揮出的一擊。大招可能換成另一把
  let struck = null; // 這一擊已經打中的
  let start = null; // 這一擊開始的位置
  let nextId = firstId; // 兩把武器的子彈不能同號

  const alive = () => enemies().filter(({ hp }) => hp > 0);

  // 站在 from、以 heading 為中心、reach 以內的扇形。回傳 [敵人, 距離]
  function within(from, heading, reach, arcDeg) {
    return alive().flatMap((enemy) => {
      const [dx, dz] = [enemy.x - from.x, enemy.z - from.z];
      const center = Math.hypot(dx, dz);
      const extra = (enemy.reach ?? enemy.r) - enemy.r; // 泡泡比身體大多少
      const distance = Math.max(0, center - extra);
      const off = center > 1e-9 ? Math.abs(wrap(Math.atan2(dx, dz) - heading)) : 0;
      const away = center > extra ? Math.max(0, off - Math.asin(extra / center)) : 0;
      const close = distance <= PLAYER.radius + enemy.r + TOUCHING && away <= 60 * RAD;
      return distance <= reach && (close || away <= (arcDeg / 2) * RAD + 1e-9) ? [[enemy, distance]] : [];
    });
  }

  function blast() {
    const { arcDeg, bands } = spec;
    const heading = player.aim;
    emit('blast', { heading });
    for (const [enemy, distance] of within(player, heading, bands.at(-1)[0], arcDeg))
      strike(enemy, { damage: bands.find(([reach]) => distance <= reach)[1], heading: Math.atan2(enemy.x - player.x, enemy.z - player.z) });
  }

  // 每一步都檢查整段路徑，再快也不會穿過敵人。回傳子彈是否還在飛
  function fly(bullet, dt) {
    // 從角色中心算起，第一步補上到槍口的距離，貼身的敵人才打得到
    const reach = WEAPON.bulletSpeed * dt + (bullet.travelled === 0 ? spec.muzzleAhead : 0);
    const [dx, dz] = [Math.sin(bullet.heading) * reach, Math.cos(bullet.heading) * reach];
    const to = { x: bullet.x + dx, z: bullet.z + dz };
    let first = 1;
    let target = null;
    for (const enemy of alive()) {
      const t = sweep(bullet, to, { x: enemy.x, z: enemy.z, r: enemy.reach ?? enemy.r });
      if (t === null || t > first || (t === first && target)) continue;
      first = t;
      target = enemy;
    }
    let wall = false;
    for (const [from, delta] of [[bullet.x, dx], [bullet.z, dz]]) {
      if (delta === 0) continue;
      const t = (Math.sign(delta) * arena.half - from) / delta;
      if (t > first) continue;
      first = Math.max(0, t);
      target = null;
      wall = true;
    }
    bullet.x += dx * first;
    bullet.z += dz * first;
    bullet.travelled += reach * first;
    if (target) strike(target, { damage: spec.damage, heading: bullet.heading, x: bullet.x, z: bullet.z });
    else if (wall) emit('wall', { x: bullet.x, z: bullet.z });
    return !target && !wall;
  }

  // 揮擊的這一小步：前衝，並在命中的時間內檢查範圍
  function swing(dt) {
    const { step, heading } = player.swing;
    const { damage, hitAt, until = hitAt, reach, arcDeg, dash, knock, launch } = spec.single ?? spec.swings[step - 1];
    const before = player.swing.time;
    const now = (player.swing.time += dt);
    if (dash) {
      const share = Math.max(0, Math.min(now, dash.to) - Math.max(before, dash.from)) / (dash.to - dash.from);
      const length = dash.distance * share;
      Object.assign(player, arena.confine(player.x + Math.sin(heading) * length, player.z + Math.cos(heading) * length, PLAYER.radius));
    }
    // 前衝時起點附近也算，剛好在身邊的才不會因為衝過頭而漏掉
    if (now >= hitAt - 1e-9 && before < until)
      for (const [enemy, distance] of [player, ...(dash ? [start] : [])].flatMap((from) => within(from, heading, reach, arcDeg))) {
        if (struck.has(enemy.id)) continue;
        struck.add(enemy.id);
        // 往外推：正前方的往前，旁邊的略往旁邊
        const out = distance > 1e-9 ? wrap(Math.atan2(enemy.x - player.x, enemy.z - player.z) - heading) : 0;
        strike(enemy, { damage, heading: wrap(heading + out * 0.5), knock, launch, step, weapon: id });
      }
    if (now >= MELEE.shown[step - 1]) player.swing = null;
  }

  return {
    bullets,

    // 近戰的前 0.35 秒不能走，也不能轉向
    get locked() {
      return player.swing !== null && player.swing.time < MELEE.lock - 1e-9;
    },

    // 開始 weapon.js 決定的一次攻擊，朝玩家目前的面向
    act({ type, hand, step }) {
      const heading = player.aim;
      if (type === 'swing') {
        player.swing = mine = { step, time: 0, heading };
        struck = new Set();
        start = { x: player.x, z: player.z };
        emit('swing', { step, heading, weapon: id });
        return;
      }
      emit('shot', { hand, weapon: id }); // 處理事件時手上可能已經換了武器
      if (spec.kind === 'cone') blast();
      else bullets.push({ id: nextId++, x: player.x, z: player.z, heading: heading + (random() - 0.5) * (spec.spread ?? 0) * RAD, hand, travelled: 0, ahead: spec.muzzleAhead });
    },

    step(dt) {
      if (player.swing && player.swing === mine) swing(dt);
      for (let i = bullets.length - 1; i >= 0; i--) if (!fly(bullets[i], dt)) bullets.splice(i, 1);
    },

    // 中斷揮擊，已經射出的子彈繼續飛
    cancel() {
      if (player.swing === mine) player.swing = null;
    },
  };
}
