// 目前角色的大招特效。換角色時重新建立，舊的整組釋放。
import { createKit } from './kit.js';
import { EFFECTS } from './effects.js';

// hero 為場上的角色：璃奈換裝、果林的分身使用
export function createPowerEffects({ scene, camera, id, color, hero }) {
  const kit = createKit(scene, camera, color);
  const effect = EFFECTS[id](kit, { camera, hero });
  const idle = () => !kit.alive() && !effect.alive?.();
  kit.group.visible = false;

  return {
    // now 見 effects.js
    update(dt, now) {
      const busy = now.view !== null || !idle() || now.zombies.some(({ hold }) => hold);
      if (!busy) {
        kit.group.visible = false;
        return;
      }
      kit.group.visible = true;
      effect.update(dt, now);
      kit.tick(dt);
    },
    // 規則發生的事，只處理與這一招有關的
    on(event, now) {
      if (event.type === 'hit' && !event.power) return;
      kit.group.visible = true;
      effect.on?.(event, now);
    },
    // 先畫一次，發動的那一刻才不會因為編譯著色器而卡頓
    warm(render) {
      const seen = [];
      kit.group.visible = true;
      effect.warm?.();
      kit.group.traverse((object) => {
        seen.push([object, object.visible, object.count]);
        object.visible = true;
        if (object.isInstancedMesh) object.count = Math.max(1, object.count);
      });
      render();
      for (const [object, visible, count] of seen) {
        object.visible = visible;
        if (count !== undefined) object.count = count;
      }
      kit.group.visible = false;
      effect.reset?.();
    },
    reset() {
      kit.reset();
      effect.reset?.();
      kit.group.visible = false;
    },
    alive: () => kit.group.visible && !idle(),
    dispose() {
      effect.dispose?.();
      kit.dispose();
    },
  };
}
