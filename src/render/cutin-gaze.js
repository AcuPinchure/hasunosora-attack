// 發動動畫共用：眼睛轉向鏡頭。原始姿勢的眼睛朝正前方。
import * as THREE from 'three';
import { clamp } from '../math.js';

// 眼睛的骨頭以頭的中心為軸，轉一點瞳孔就移動很多：實際只要轉視線角度的這個比例，再多瞳孔會跑出眼眶
export const GAZE = { share: 0.28, most: 0.2 };

export function createGaze(mesh, camera) {
  const eyes = ['右目', '左目'].map((name) => mesh.bones.get(name));
  const gaze = new THREE.Vector3();
  return () => {
    for (const eye of eyes) {
      eye.parent.worldToLocal(gaze.copy(camera.position)).sub(eye.position);
      eye.rotation.set(clamp(-Math.atan2(gaze.y, Math.hypot(gaze.x, gaze.z)) * GAZE.share, GAZE.most / 2), clamp(Math.atan2(gaze.x, gaze.z) * GAZE.share, GAZE.most), 0, 'YXZ');
      eye.updateWorldMatrix(false, true);
    }
  };
}
