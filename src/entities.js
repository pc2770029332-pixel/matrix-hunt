import * as THREE from 'three';
import {
  PLAYER_BASE, LEVEL, EQUIPMENT, ENEMY_TYPES, WEAPONS, WEAPON_DEFAULTS, SPAWNER_RULES,
} from './config.js';
import { clamp, makeHealthBar, makeLabelSprite } from './helpers.js';

/** 每局开局时的武器状态：默认拥有脉冲步枪 + 追踪手枪，其余武器需在基地解锁 */
function makeWeaponState() {
  const ids = Object.keys(WEAPONS);
  return {
    owned: Object.fromEntries(ids.map((id) => [id, Boolean(WEAPONS[id].startOwned)])),
    levels: Object.fromEntries(ids.map((id) => [id, 1])),
    ammo: Object.fromEntries(ids.map((id) => [id, WEAPON_DEFAULTS.magSize])),
    primary: WEAPON_DEFAULTS.primary,
    secondary: WEAPON_DEFAULTS.secondary,
    activeSlot: 'primary',
    lastGunSlot: 'primary',
  };
}

// ============================================================
// Low-Poly 材质与几何构造工具（明快白天科幻风格）
// ============================================================
function flatMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: 0.5,
    metalness: 0.25,
    ...opts,
  });
}

function metalMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    flatShading: true,
    roughness: 0.34,
    metalness: 0.62,
    ...opts,
  });
}

function glowMat(color, intensity = 1.8, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    flatShading: true,
    roughness: 0.25,
    metalness: 0.2,
    ...opts,
  });
}

function glassMat(color, opacity = 0.52, intensity = 1.15) {
  return new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: intensity,
    flatShading: true,
    roughness: 0.18,
    metalness: 0.1,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
}

function setShadows(root) {
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData && o.userData.noShadow) {
      o.castShadow = false;
      o.receiveShadow = false;
      return;
    }
    o.castShadow = true;
    o.receiveShadow = true;
  });
}

function addMesh(parent, geo, mat, pos = null, rot = null, scale = null) {
  const mesh = new THREE.Mesh(geo, mat);
  if (pos) mesh.position.set(pos[0], pos[1], pos[2]);
  if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
  if (scale) mesh.scale.set(scale[0], scale[1], scale[2]);
  parent.add(mesh);
  return mesh;
}

function addBox(parent, w, h, d, x, y, z, material, rot = null) {
  return addMesh(parent, new THREE.BoxGeometry(w, h, d), material, [x, y, z], rot);
}

/** 收集用于受击/冰冻/灼烧着色的基础材质及其原始自发光值 */
function recordTintMaterials(mats) {
  return mats.map((mat) => ({
    mat,
    baseEmissive: mat.emissive.clone(),
    baseIntensity: mat.emissiveIntensity,
  }));
}

const _tmpColor = new THREE.Color();
const _hitColor = new THREE.Color(0xffffff);
const _slowColor = new THREE.Color(0x45e6ff);
const _burnColor = new THREE.Color(0xff5a1f);

function applyStatusTint(records, hitFlash = 0, slowed = false, burning = false, time = 0) {
  for (let i = 0; i < records.length; i += 1) {
    const r = records[i];
    if (hitFlash > 0.01) {
      r.mat.emissive.copy(r.baseEmissive).lerp(_hitColor, clamp(hitFlash, 0, 1));
      r.mat.emissiveIntensity = r.baseIntensity + hitFlash * 1.45;
    } else if (burning) {
      const pulse = 0.55 + 0.35 * Math.sin(time * 18 + i);
      r.mat.emissive.copy(r.baseEmissive).lerp(_burnColor, 0.78);
      r.mat.emissiveIntensity = r.baseIntensity + pulse * 0.85;
    } else if (slowed) {
      const shimmer = 0.55 + 0.2 * Math.sin(time * 6 + i);
      r.mat.emissive.copy(r.baseEmissive).lerp(_slowColor, 0.72);
      r.mat.emissiveIntensity = r.baseIntensity + shimmer * 0.65;
    } else {
      r.mat.emissive.copy(r.baseEmissive);
      r.mat.emissiveIntensity = r.baseIntensity;
    }
  }
}

/** 构建一把带星芒锥体的枪口火焰，供开火瞬间闪现 */
function createMuzzleFlashMesh(color, scale = 1) {
  const flash = new THREE.Group();
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  });
  const outerMat = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.42 * scale, 5), outerMat);
  cone.rotation.x = Math.PI / 2;
  cone.position.z = 0.18 * scale;
  cone.userData.noShadow = true;
  flash.add(cone);

  const finA = new THREE.Mesh(new THREE.OctahedronGeometry(0.14 * scale, 0), coreMat);
  finA.scale.set(1.3, 0.35, 1.0);
  finA.userData.noShadow = true;
  flash.add(finA);

  const finB = new THREE.Mesh(new THREE.OctahedronGeometry(0.14 * scale, 0), outerMat);
  finB.scale.set(0.35, 1.3, 1.0);
  finB.userData.noShadow = true;
  flash.add(finB);

  flash.visible = false;
  return flash;
}

// ============================================================
// 5 把差异化 Low-Poly 科幻武器模型（游戏内 + 设定稿共用）
// 约定：枪口统一指向局部 +Z，握把大致位于原点附近
// ============================================================
export function createWeaponModel(weaponId) {
  const root = new THREE.Group();
  const whiteArmor = flatMat(0xe8f1f8, { roughness: 0.36, metalness: 0.28 });
  const darkSlate = metalMat(0x233142, { roughness: 0.44, metalness: 0.52 });
  const gunmetal = metalMat(0x3a4a5c, { roughness: 0.38, metalness: 0.6 });
  const gripMat = flatMat(0x161e29, { roughness: 0.78, metalness: 0.15 });

  const muzzle = new THREE.Object3D();
  let muzzleFlash = null;
  const railCoils = [];

  if (weaponId === 'pulse') {
    // 1. 脉冲步枪：流畅白/深蓝灰突击卡宾，顶部与两侧青色能量导轨、全息瞄准镜、斜插弹匣
    const cyanGlow = glowMat(0x3ce8ff, 2.0);
    // 握把与枪托
    addBox(root, 0.09, 0.22, 0.11, 0, -0.1, -0.05, gripMat, [0.22, 0, 0]);
    addBox(root, 0.11, 0.18, 0.34, 0, 0.01, -0.26, darkSlate);
    addBox(root, 0.12, 0.14, 0.08, 0, -0.01, -0.44, gripMat);
    // 主机匣
    addBox(root, 0.14, 0.18, 0.56, 0, 0.06, 0.16, whiteArmor);
    addBox(root, 0.15, 0.08, 0.48, 0, 0.0, 0.18, darkSlate);
    // 斜插弹匣
    addBox(root, 0.08, 0.26, 0.13, 0, -0.11, 0.28, darkSlate, [0.18, 0, 0]);
    // 枪管与护木
    addBox(root, 0.11, 0.12, 0.38, 0, 0.07, 0.58, gunmetal);
    addMesh(root, new THREE.CylinderGeometry(0.036, 0.042, 0.42, 6), darkSlate, [0, 0.07, 0.74], [Math.PI / 2, 0, 0]);
    // 两侧青色能量导轨
    addBox(root, 0.155, 0.032, 0.64, 0, 0.09, 0.34, cyanGlow);
    // 全息瞄准镜
    addBox(root, 0.08, 0.03, 0.22, 0, 0.165, 0.12, gunmetal);
    addBox(root, 0.09, 0.09, 0.03, 0, 0.21, 0.06, darkSlate);
    addBox(root, 0.06, 0.06, 0.02, 0, 0.21, 0.07, glassMat(0x4defff, 0.55, 1.5));
    // 发光枪口环
    addMesh(root, new THREE.CylinderGeometry(0.052, 0.052, 0.07, 6), cyanGlow, [0, 0.07, 0.94], [Math.PI / 2, 0, 0]);
    muzzle.position.set(0, 0.07, 0.98);
    muzzleFlash = createMuzzleFlashMesh(0x6fe8ff, 0.95);
  } else if (weaponId === 'rail') {
    // 2. 磁轨炮：长双轨重型狙击磁轨炮 + 紫罗兰等离子线圈（随蓄力发光增强）
    const violetGlow = glowMat(0xb96eff, 1.8);
    // 厚重枪托与机匣
    addBox(root, 0.11, 0.24, 0.12, 0, -0.1, -0.05, gripMat, [0.2, 0, 0]);
    addBox(root, 0.15, 0.24, 0.42, 0, 0.02, -0.28, darkSlate);
    addBox(root, 0.16, 0.28, 0.1, 0, 0.0, -0.5, gunmetal);
    addBox(root, 0.18, 0.24, 0.52, 0, 0.07, 0.18, whiteArmor);
    addBox(root, 0.2, 0.11, 0.44, 0, -0.01, 0.2, darkSlate);
    // 狙击高倍瞄镜
    addMesh(root, new THREE.CylinderGeometry(0.048, 0.042, 0.42, 6), darkSlate, [0, 0.25, 0.16], [Math.PI / 2, 0, 0]);
    addMesh(root, new THREE.CylinderGeometry(0.036, 0.036, 0.03, 6), violetGlow, [0, 0.25, 0.37], [Math.PI / 2, 0, 0]);
    // 双平行磁轨（上轨 & 下轨）
    addBox(root, 0.11, 0.06, 0.92, 0, 0.14, 0.86, gunmetal);
    addBox(root, 0.11, 0.06, 0.92, 0, 0.0, 0.86, gunmetal);
    // 中央等离子导能槽
    addBox(root, 0.045, 0.055, 0.88, 0, 0.07, 0.84, violetGlow);
    // 4 个紫罗兰等离子加速线圈（蓄力时发光与微震）
    for (let i = 0; i < 4; i += 1) {
      const coilMat = glowMat(0xc780ff, 1.2);
      const coil = addMesh(
        root,
        new THREE.TorusGeometry(0.088, 0.022, 5, 6),
        coilMat,
        [0, 0.07, 0.54 + i * 0.22],
      );
      railCoils.push(coil);
    }
    // 磁轨前端亮紫光口
    addMesh(root, new THREE.OctahedronGeometry(0.065, 0), violetGlow, [0, 0.07, 1.34]);
    muzzle.position.set(0, 0.07, 1.38);
    muzzleFlash = createMuzzleFlashMesh(0xc38bff, 1.35);
  } else if (weaponId === 'shotgun') {
    // 3. 等离子霰弹：粗犷宽口径紧凑战术霰弹 + 琥珀橙散热槽 + 泵动护木 + 宽炮口罩
    const amberGlow = glowMat(0xff9a33, 2.0);
    addBox(root, 0.1, 0.22, 0.12, 0, -0.1, -0.06, gripMat, [0.26, 0, 0]);
    addBox(root, 0.13, 0.19, 0.32, 0, 0.02, -0.26, darkSlate);
    // 宽体厚重机匣
    addBox(root, 0.2, 0.22, 0.56, 0, 0.07, 0.16, gunmetal);
    addBox(root, 0.21, 0.09, 0.42, 0, 0.14, 0.18, whiteArmor);
    // 琥珀橙散热片（左右两侧各 3 道）
    for (let i = 0; i < 3; i += 1) {
      addBox(root, 0.225, 0.06, 0.05, 0, 0.07, 0.08 + i * 0.11, amberGlow);
    }
    // 泵动下护木与粗口径弹管
    addBox(root, 0.16, 0.11, 0.3, 0, -0.03, 0.48, darkSlate);
    addMesh(root, new THREE.CylinderGeometry(0.055, 0.055, 0.42, 6), gripMat, [0, -0.02, 0.62], [Math.PI / 2, 0, 0]);
    // 宽矩形炮口罩与内部发光膛口
    addBox(root, 0.19, 0.15, 0.32, 0, 0.09, 0.62, darkSlate);
    addBox(root, 0.15, 0.1, 0.06, 0, 0.09, 0.77, amberGlow);
    muzzle.position.set(0, 0.09, 0.81);
    muzzleFlash = createMuzzleFlashMesh(0xffb067, 1.25);
  } else if (weaponId === 'tracker') {
    // 4. 追踪手枪：紧凑锋利智能手枪 + 翡翠绿锁定激光盒 + 能量核心窗
    const emeraldGlow = glowMat(0x4dff9e, 2.2);
    addBox(root, 0.085, 0.22, 0.11, 0, -0.09, -0.04, gripMat, [0.24, 0, 0]);
    // 切角套筒与银白顶盖
    addBox(root, 0.11, 0.13, 0.46, 0, 0.06, 0.14, whiteArmor);
    addBox(root, 0.12, 0.06, 0.36, 0, 0.01, 0.16, darkSlate);
    // 侧翼翡翠核心灯条
    addBox(root, 0.128, 0.035, 0.22, 0, 0.075, 0.14, emeraldGlow);
    // 下挂智能锁定激光模块盒
    addBox(root, 0.09, 0.075, 0.2, 0, -0.03, 0.31, gunmetal);
    addMesh(root, new THREE.OctahedronGeometry(0.032, 0), emeraldGlow, [0, -0.03, 0.42]);
    // 顶部微瞄点与枪口
    addBox(root, 0.045, 0.04, 0.06, 0, 0.14, 0.02, emeraldGlow);
    addMesh(root, new THREE.CylinderGeometry(0.032, 0.038, 0.12, 6), darkSlate, [0, 0.07, 0.4], [Math.PI / 2, 0, 0]);
    muzzle.position.set(0, 0.07, 0.48);
    muzzleFlash = createMuzzleFlashMesh(0x7dffb2, 0.78);
  } else {
    // 5. 冰霜发射器（frost）：科幻低温发射器 + 半透明冰蓝双侧冷媒罐 + 霜晶喇叭发射口
    const cryoGlow = glowMat(0x6fefff, 2.0);
    const cryoGlass = glassMat(0x88f4ff, 0.62, 1.3);
    const steelBlue = flatMat(0x527fa3, { roughness: 0.4, metalness: 0.42 });
    addBox(root, 0.095, 0.22, 0.11, 0, -0.1, -0.05, gripMat, [0.22, 0, 0]);
    addBox(root, 0.12, 0.18, 0.32, 0, 0.02, -0.25, steelBlue);
    // 主发射器车身
    addBox(root, 0.16, 0.18, 0.56, 0, 0.06, 0.18, whiteArmor);
    addBox(root, 0.12, 0.09, 0.36, 0, 0.14, 0.22, steelBlue);
    // 左右双侧半透明冰蓝冷媒罐
    for (const sx of [-0.125, 0.125]) {
      addMesh(root, new THREE.CylinderGeometry(0.052, 0.052, 0.34, 6), cryoGlass, [sx, 0.05, 0.24], [Math.PI / 2, 0, 0]);
      addMesh(root, new THREE.CylinderGeometry(0.058, 0.058, 0.04, 6), darkSlate, [sx, 0.05, 0.08], [Math.PI / 2, 0, 0]);
      addMesh(root, new THREE.CylinderGeometry(0.058, 0.058, 0.04, 6), darkSlate, [sx, 0.05, 0.4], [Math.PI / 2, 0, 0]);
    }
    // 低温传导管与六边形扩张发射盘
    addMesh(root, new THREE.CylinderGeometry(0.055, 0.065, 0.28, 6), steelBlue, [0, 0.06, 0.56], [Math.PI / 2, 0, 0]);
    addMesh(root, new THREE.CylinderGeometry(0.145, 0.065, 0.18, 6), whiteArmor, [0, 0.06, 0.75], [Math.PI / 2, 0, 0]);
    addMesh(root, new THREE.OctahedronGeometry(0.075, 0), cryoGlow, [0, 0.06, 0.81]);
    muzzle.position.set(0, 0.06, 0.88);
    muzzleFlash = createMuzzleFlashMesh(0x8fe8ff, 1.05);
  }

  muzzle.add(muzzleFlash);
  root.add(muzzle);
  root.userData.weaponId = weaponId;
  root.userData.muzzle = muzzle;
  root.userData.muzzleFlash = muzzleFlash;
  root.userData.railCoils = railCoils;
  setShadows(root);
  return { root, muzzle, muzzleFlash, railCoils };
}

// ============================================================
// 玩家：回收员·岚（分层关节骨骼 + 5 武器 + 3 外骨骼 + 龙息导弹荚）
// 约定：角色朝向局部 +Z，解剖学右侧为 -X，左侧为 +X
// ============================================================
export function createPlayer(scene) {
  const group = new THREE.Group();

  // 明快白天 Low-Poly 科幻配色
  const whiteArmor = flatMat(0xe6f0f7, { roughness: 0.36, metalness: 0.28 });
  const steelTrim = metalMat(0x7c95ad, { roughness: 0.4, metalness: 0.5 });
  const undersuit = flatMat(0x233c59, { roughness: 0.62, metalness: 0.2 });
  const darkMech = metalMat(0x1a2533, { roughness: 0.48, metalness: 0.55 });
  const visorMat = glowMat(0x38e4ff, 2.1);
  const coreCyan = glowMat(0x00d4ff, 1.9);

  // 外骨骼材质
  const exoArmMat = flatMat(0xff9c33, { roughness: 0.35, metalness: 0.42 });
  const exoArmGlow = glowMat(0xffc05c, 1.8);
  const exoChestMat = flatMat(0x38cfff, { roughness: 0.32, metalness: 0.45 });
  const exoChestGlow = glowMat(0x9bf5ff, 2.2);
  const exoLegMat = flatMat(0x4dffaa, { roughness: 0.34, metalness: 0.4 });
  const exoLegGlow = glowMat(0x8affca, 1.9);
  const flameMat = new THREE.MeshBasicMaterial({
    color: 0x45e8ff,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
  });

  const tintRecords = recordTintMaterials([whiteArmor, steelTrim, undersuit, exoArmMat, exoChestMat, exoLegMat]);

  // ---------- 骨盆根节点 ----------
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.96, 0);
  group.add(pelvis);

  // 骨盆装甲与战术腰带
  addBox(pelvis, 0.62, 0.24, 0.38, 0, 0.04, 0, undersuit);
  addBox(pelvis, 0.68, 0.1, 0.42, 0, 0.12, 0, darkMech);
  addBox(pelvis, 0.24, 0.22, 0.14, 0, -0.02, 0.18, whiteArmor);
  for (const sx of [-0.34, 0.34]) {
    addBox(pelvis, 0.1, 0.16, 0.22, sx, 0.08, 0.02, steelTrim);
  }

  // ---------- 双腿关节链 ----------
  function buildLeg(sideSign) {
    // sideSign: +1 = left (+X), -1 = right (-X)
    const hip = new THREE.Group();
    hip.position.set(sideSign * 0.21, -0.04, 0);
    pelvis.add(hip);

    const thigh = new THREE.Group();
    hip.add(thigh);
    addMesh(thigh, new THREE.CylinderGeometry(0.14, 0.115, 0.42, 6), undersuit, [0, -0.21, 0]);
    // 银白外侧护腿甲片
    addBox(thigh, 0.12, 0.32, 0.2, sideSign * 0.09, -0.2, 0.02, whiteArmor, [0, 0, sideSign * -0.08]);
    addBox(thigh, 0.16, 0.26, 0.1, 0, -0.19, 0.11, whiteArmor);

    const knee = new THREE.Group();
    knee.position.set(0, -0.44, 0);
    thigh.add(knee);

    // 护膝
    addMesh(knee, new THREE.OctahedronGeometry(0.115, 0), steelTrim, [0, 0.01, 0.09], [0, Math.PI / 4, 0], [1, 1.15, 0.75]);

    const shin = new THREE.Group();
    knee.add(shin);
    addMesh(shin, new THREE.CylinderGeometry(0.115, 0.095, 0.38, 6), undersuit, [0, -0.2, 0]);
    addBox(shin, 0.17, 0.34, 0.14, 0, -0.2, 0.07, whiteArmor);
    // 装甲战靴
    addBox(shin, 0.22, 0.16, 0.36, 0, -0.42, 0.06, darkMech);
    addBox(shin, 0.2, 0.1, 0.18, 0, -0.39, 0.17, whiteArmor, [0.22, 0, 0]);
    addBox(shin, 0.18, 0.05, 0.38, 0, -0.49, 0.06, steelTrim);

    // 外骨骼腿甲（隐藏，装备后显示）
    const legExo = new THREE.Group();
    legExo.visible = false;
    addBox(legExo, 0.24, 0.32, 0.24, 0, -0.18, 0.05, exoLegMat);
    addBox(legExo, 0.08, 0.38, 0.1, sideSign * 0.15, -0.16, -0.02, darkMech);
    addMesh(legExo, new THREE.ConeGeometry(0.06, 0.22, 5), exoLegGlow, [sideSign * 0.14, 0.02, 0.05], [0.2, 0, sideSign * -0.25]);
    // 小腿推进喷口
    addMesh(legExo, new THREE.CylinderGeometry(0.055, 0.075, 0.18, 6), darkMech, [0, -0.18, -0.16], [0.35, 0, 0]);
    const calfGlow = addMesh(legExo, new THREE.ConeGeometry(0.05, 0.18, 5), exoLegGlow, [0, -0.3, -0.21], [Math.PI + 0.35, 0, 0]);
    calfGlow.userData.noShadow = true;
    shin.add(legExo);

    return { hip, thigh, knee, shin, legExo };
  }

  const leftLeg = buildLeg(1);
  const rightLeg = buildLeg(-1);

  // ---------- 上半身（腰部枢轴：支持瞄准俯仰与躯干扭转） ----------
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.14, 0);
  pelvis.add(upperBody);

  // 腹部束腰 + 宽肩切面胸甲
  addMesh(upperBody, new THREE.CylinderGeometry(0.28, 0.24, 0.3, 6), undersuit, [0, 0.15, 0]);
  addBox(upperBody, 0.72, 0.48, 0.44, 0, 0.5, 0, whiteArmor);
  // 胸口斜切装甲板 + 青色核心灯条
  addBox(upperBody, 0.56, 0.28, 0.12, 0, 0.56, 0.22, whiteArmor, [-0.14, 0, 0]);
  addBox(upperBody, 0.42, 0.055, 0.06, 0, 0.62, 0.27, coreCyan);
  addMesh(upperBody, new THREE.OctahedronGeometry(0.085, 0), coreCyan, [0, 0.5, 0.27], [0, 0, Math.PI / 4], [1, 1, 0.45]);
  // 高领护颈
  addMesh(upperBody, new THREE.CylinderGeometry(0.22, 0.26, 0.14, 6), steelTrim, [0, 0.76, -0.02]);

  // 背部战术喷射背包 + 双推进喷口
  const jetpack = new THREE.Group();
  jetpack.position.set(0, 0.52, -0.32);
  upperBody.add(jetpack);
  addBox(jetpack, 0.52, 0.5, 0.22, 0, 0.02, 0, darkMech);
  addBox(jetpack, 0.4, 0.34, 0.12, 0, 0.06, -0.1, whiteArmor);
  addBox(jetpack, 0.22, 0.05, 0.06, 0, 0.14, -0.16, coreCyan);
  // 侧稳定翼
  for (const sx of [-0.3, 0.3]) {
    addBox(jetpack, 0.08, 0.32, 0.16, sx, 0.08, -0.05, steelTrim, [0.2, 0, sx > 0 ? -0.18 : 0.18]);
  }
  const thrusterFlames = [];
  for (const sx of [-0.16, 0.16]) {
    addMesh(jetpack, new THREE.CylinderGeometry(0.06, 0.09, 0.16, 6), gunmetalMatHelper(), [sx, -0.24, -0.02], [0.22, 0, 0]);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.38, 6), flameMat.clone());
    flame.position.set(sx, -0.45, -0.07);
    flame.rotation.x = Math.PI + 0.22;
    flame.userData.noShadow = true;
    jetpack.add(flame);
    thrusterFlames.push(flame);
  }

  // 外骨骼胸甲（默认隐藏）
  const chestExo = new THREE.Group();
  chestExo.visible = false;
  addBox(chestExo, 0.82, 0.42, 0.54, 0, 0.52, 0.02, exoChestMat);
  // 发光弧形反应炉核心
  addMesh(chestExo, new THREE.CylinderGeometry(0.14, 0.14, 0.08, 6), darkMech, [0, 0.54, 0.29], [Math.PI / 2, 0, 0]);
  addMesh(chestExo, new THREE.OctahedronGeometry(0.105, 0), exoChestGlow, [0, 0.54, 0.32], [0, 0, 0], [1, 1, 0.5]);
  // 领部装甲护翼
  for (const sx of [-0.32, 0.32]) {
    addBox(chestExo, 0.14, 0.28, 0.24, sx, 0.84, -0.06, exoChestMat, [-0.2, 0, sx > 0 ? -0.28 : 0.28]);
    addBox(chestExo, 0.05, 0.22, 0.05, sx * 1.1, 0.88, -0.04, exoChestGlow, [-0.2, 0, sx > 0 ? -0.28 : 0.28]);
  }
  upperBody.add(chestExo);

  // 集齐三件外骨骼后解锁的左肩「龙息微型导弹发射荚」
  const missilePod = new THREE.Group();
  missilePod.position.set(0.46, 0.94, -0.1);
  missilePod.visible = false;
  addBox(missilePod, 0.08, 0.24, 0.08, -0.1, -0.12, 0, darkMech, [0, 0, -0.35]);
  addBox(missilePod, 0.3, 0.24, 0.34, 0.02, 0.06, 0.04, darkMech);
  addBox(missilePod, 0.32, 0.07, 0.32, 0.02, 0.18, 0.04, exoArmMat);
  const warheadMat = glowMat(0xff5b2e, 2.2);
  for (const wx of [-0.07, 0.07]) {
    for (const wy of [0.01, 0.11]) {
      addMesh(missilePod, new THREE.ConeGeometry(0.036, 0.11, 5), warheadMat, [0.02 + wx, wy, 0.22], [Math.PI / 2, 0, 0]);
    }
  }
  upperBody.add(missilePod);

  // ---------- 头部与科幻战术头盔 ----------
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.84, 0.02);
  upperBody.add(headPivot);

  addMesh(headPivot, new THREE.CylinderGeometry(0.11, 0.13, 0.14, 6), undersuit, [0, 0.04, 0]);
  // 切面头盔主体
  addMesh(headPivot, new THREE.DodecahedronGeometry(0.28, 0), whiteArmor, [0, 0.26, 0], [0, Math.PI / 5, 0], [0.96, 1.04, 1.06]);
  // 头顶脊线装甲
  addBox(headPivot, 0.12, 0.12, 0.44, 0, 0.46, -0.02, steelTrim, [0.08, 0, 0]);
  // 下颌护罩
  addBox(headPivot, 0.3, 0.13, 0.22, 0, 0.14, 0.15, darkMech, [0.18, 0, 0]);
  // 角度发光青色面罩
  addBox(headPivot, 0.42, 0.14, 0.16, 0, 0.27, 0.21, visorMat, [-0.1, 0, 0]);
  // 双耳通讯舱 + 左侧微型天线
  for (const sx of [-0.27, 0.27]) {
    addMesh(headPivot, new THREE.CylinderGeometry(0.085, 0.085, 0.08, 6), darkMech, [sx, 0.26, -0.02], [0, 0, Math.PI / 2]);
    addMesh(headPivot, new THREE.CylinderGeometry(0.035, 0.035, 0.09, 6), coreCyan, [sx, 0.26, -0.02], [0, 0, Math.PI / 2]);
  }
  addMesh(headPivot, new THREE.CylinderGeometry(0.012, 0.018, 0.28, 5), steelTrim, [0.29, 0.44, -0.06], [-0.25, 0, -0.08]);

  // ---------- 双臂关节链 ----------
  function buildArm(sideSign) {
    // sideSign: +1 = left (+X), -1 = right (-X)
    const shoulder = new THREE.Group();
    shoulder.position.set(sideSign * 0.48, 0.66, 0);
    upperBody.add(shoulder);

    // 基础肩甲
    addMesh(shoulder, new THREE.DodecahedronGeometry(0.16, 0), whiteArmor, [sideSign * 0.04, 0.02, 0], [0, 0, sideSign * -0.2], [1.15, 0.9, 1.1]);

    const upperArm = new THREE.Group();
    shoulder.add(upperArm);
    addMesh(upperArm, new THREE.CylinderGeometry(0.105, 0.09, 0.34, 6), undersuit, [0, -0.18, 0]);
    addBox(upperArm, 0.12, 0.22, 0.16, sideSign * 0.06, -0.16, 0, steelTrim);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.35, 0);
    upperArm.add(elbow);

    addMesh(elbow, new THREE.OctahedronGeometry(0.09, 0), darkMech, [0, 0, 0]);

    const forearm = new THREE.Group();
    elbow.add(forearm);
    addMesh(forearm, new THREE.CylinderGeometry(0.095, 0.08, 0.32, 6), whiteArmor, [0, -0.17, 0]);
    // 战术手套/拳头
    addBox(forearm, 0.14, 0.15, 0.15, 0, -0.36, 0.01, darkMech);

    const handAnchor = new THREE.Object3D();
    handAnchor.position.set(0, -0.38, 0.05);
    forearm.add(handAnchor);

    // 外骨骼臂甲（分肩部动力护肩 + 前臂液压重拳护手，默认隐藏）
    const armExoShoulder = new THREE.Group();
    armExoShoulder.visible = false;
    addBox(armExoShoulder, 0.32, 0.26, 0.36, sideSign * 0.09, 0.06, 0, exoArmMat, [0, 0, sideSign * -0.25]);
    addBox(armExoShoulder, 0.08, 0.2, 0.22, sideSign * 0.22, 0.1, 0, exoArmGlow, [0, 0, sideSign * -0.25]);
    shoulder.add(armExoShoulder);

    const armExoForearm = new THREE.Group();
    armExoForearm.visible = false;
    addBox(armExoForearm, 0.21, 0.3, 0.22, sideSign * 0.02, -0.22, 0.02, exoArmMat);
    addMesh(armExoForearm, new THREE.CylinderGeometry(0.032, 0.032, 0.28, 5), exoArmGlow, [sideSign * 0.12, -0.2, 0]);
    addBox(armExoForearm, 0.18, 0.12, 0.18, 0, -0.37, 0.03, darkMech);
    forearm.add(armExoForearm);

    return {
      shoulder,
      upperArm,
      elbow,
      forearm,
      handAnchor,
      armExoShoulder,
      armExoForearm,
    };
  }

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  // ---------- 武器挂点（在右手）+ 5 把武器 ----------
  const weaponSocket = new THREE.Group();
  // 当右臂前举瞄准时（elbow 向前弯曲），weaponSocket 让武器沿前臂远端自然指向 +Z
  weaponSocket.position.set(0, -0.36, 0.06);
  weaponSocket.rotation.set(Math.PI / 2, 0, 0);
  rightArm.forearm.add(weaponSocket);

  const weaponRecoilGroup = new THREE.Group();
  weaponSocket.add(weaponRecoilGroup);

  const weaponModels = {};
  const allWeaponIds = Object.keys(WEAPONS);
  let railCoils = [];
  for (const id of allWeaponIds) {
    const built = createWeaponModel(id);
    built.root.visible = id === WEAPON_DEFAULTS.primary;
    weaponRecoilGroup.add(built.root);
    weaponModels[id] = built;
    if (id === 'rail') railCoils = built.railCoils;
  }

  // ---------- 脚下光环 ----------
  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x38d8ff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.14, 32), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.04;
  ring.userData.noShadow = true;
  group.add(ring);

  group.position.set(0, 0, 48);
  scene.add(group);
  setShadows(group);

  // 缓存玩家所有网格材质的原始透明状态，用于开镜（ADS）半透明/隐藏控制
  const opacityRecords = new Map();
  group.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (let i = 0; i < mats.length; i += 1) {
      const m = mats[i];
      if (!m || opacityRecords.has(m)) continue;
      opacityRecords.set(m, {
        transparent: Boolean(m.transparent),
        opacity: typeof m.opacity === 'number' ? m.opacity : 1,
        depthWrite: m.depthWrite !== undefined ? Boolean(m.depthWrite) : true,
      });
    }
  });
  let currentOpacityAlpha = 1;

  const armArmors = [
    leftArm.armExoShoulder,
    leftArm.armExoForearm,
    rightArm.armExoShoulder,
    rightArm.armExoForearm,
  ];
  const legArmors = [leftLeg.legExo, rightLeg.legExo];

  const rig = {
    pelvis,
    upperBody,
    headPivot,
    leftHip: leftLeg.hip,
    leftThigh: leftLeg.thigh,
    leftKnee: leftLeg.knee,
    leftShin: leftLeg.shin,
    rightHip: rightLeg.hip,
    rightThigh: rightLeg.thigh,
    rightKnee: rightLeg.knee,
    rightShin: rightLeg.shin,
    leftShoulder: leftArm.shoulder,
    leftUpperArm: leftArm.upperArm,
    leftElbow: leftArm.elbow,
    leftForearm: leftArm.forearm,
    leftHandAnchor: leftArm.handAnchor,
    rightShoulder: rightArm.shoulder,
    rightUpperArm: rightArm.upperArm,
    rightElbow: rightArm.elbow,
    rightForearm: rightArm.forearm,
    rightHandAnchor: rightArm.handAnchor,
    weaponSocket,
    weaponRecoilGroup,
    thrusterFlames,
    railCoils,
    missilePod,
  };

  // 内部程序化动画状态
  const animState = {
    walkPhase: 0,
    strideAmp: 0,
    recoil: 0,
    muzzleFlashTimer: 0,
    punchAnim: 0,
    punchComboIndex: 0,
    aimBlend: 0,
    dashBlend: 0,
    meleeBlend: 0,
  };

  const player = {
    name: '回收员·少羽',
    group,
    pos: group.position,
    base: { ...PLAYER_BASE },
    level: 1,
    xp: 0,
    hp: PLAYER_BASE.maxHp,
    maxHp: PLAYER_BASE.maxHp,
    atk: PLAYER_BASE.atk,
    def: PLAYER_BASE.def,
    speed: PLAYER_BASE.speed,
    crystals: 0,
    blueprints: 0,
    weaponCores: 0,
    bossCores: 0,
    equipment: { arm: false, chest: false, leg: false },
    weapons: makeWeaponState(),
    reloadTimer: 0,
    reloadWeapon: null,
    charging: false,
    chargeTime: 0,
    punchCooldown: 0,
    punchCombo: 0,
    punchTimer: 0,
    beacon: 1,
    alive: true,
    invuln: 0,
    fireCooldown: 0,
    ultimateCooldown: 0,
    dashCooldown: 0,
    dashTime: 0,
    dashSpeed: 19,
    dashDir: new THREE.Vector3(),
    facing: new THREE.Vector3(0, 0, -1),
    hitFlash: 0,
    trailTimer: 0,
    parts: {
      chestArmor: chestExo,
      armArmors,
      legArmors,
      missilePod,
      ring,
      weapon: weaponSocket,
      muzzle: weaponModels[WEAPON_DEFAULTS.primary].muzzle,
      weaponModels,
      railCoils,
      thrusterFlames,
      rig,
    },
  };

  /** 获取当前手持远程武器 ID（近战模式返回 null） */
  function activeWeaponId() {
    if (player.weapons.activeSlot === 'primary') return player.weapons.primary;
    if (player.weapons.activeSlot === 'secondary') return player.weapons.secondary;
    return null;
  }

  /** 升到下一级所需经验 */
  player.xpToNext = function xpToNext() {
    return LEVEL.xpBase + (this.level - 1) * LEVEL.xpStep;
  };

  /** 根据等级与装备重算属性；上限提高时同步补足生命 */
  player.recompute = function recompute() {
    const lvl = this.level - 1;
    const oldMax = this.maxHp;
    this.maxHp = this.base.maxHp
      + lvl * LEVEL.hp
      + (this.equipment.chest ? (EQUIPMENT.chest.hp ?? 60) : 0);
    this.atk = this.base.atk
      + lvl * LEVEL.atk
      + (this.equipment.arm ? (EQUIPMENT.arm.atk ?? 12) : 0);
    this.def = this.base.def
      + lvl * LEVEL.def
      + (this.equipment.chest ? (EQUIPMENT.chest.def ?? 8) : 0);
    this.speed = this.base.speed + (this.equipment.leg ? EQUIPMENT.leg.speed : 0);
    if (this.maxHp > oldMax) this.hp = Math.min(this.maxHp, this.hp + (this.maxHp - oldMax));
    this.hp = Math.min(this.hp, this.maxHp);
  };

  /** 开镜（ADS）玩家模型透明度控制：alpha <= 0.02 隐藏整机，>= 0.99 还原原始材质 */
  player.setOpacity = function setOpacity(alpha) {
    const a = clamp(Number.isFinite(alpha) ? alpha : 1, 0, 1);
    currentOpacityAlpha = a;
    if (a <= 0.02) {
      group.visible = false;
      return;
    }
    group.visible = true;
    if (a >= 0.99) {
      opacityRecords.forEach((orig, mat) => {
        const changed = mat.transparent !== orig.transparent;
        mat.transparent = orig.transparent;
        mat.opacity = orig.opacity;
        mat.depthWrite = orig.depthWrite;
        if (changed) mat.needsUpdate = true;
      });
    } else {
      opacityRecords.forEach((orig, mat) => {
        const changed = !mat.transparent;
        mat.transparent = true;
        mat.opacity = orig.opacity * a;
        mat.depthWrite = false;
        if (changed) mat.needsUpdate = true;
      });
    }
  };

  /** 装备外观：三件外骨骼分别点亮不同部位；集齐后解锁左肩龙息导弹荚且光环变为金橙色 */
  player.setEquipmentVisuals = function setEquipmentVisuals() {
    this.parts.chestArmor.visible = this.equipment.chest;
    this.parts.armArmors.forEach((m) => { m.visible = this.equipment.arm; });
    this.parts.legArmors.forEach((m) => { m.visible = this.equipment.leg; });
    const all = this.equipment.arm && this.equipment.chest && this.equipment.leg;
    this.parts.missilePod.visible = all;
    this.parts.ring.material.color.set(all ? 0xffa63d : 0x38d8ff);
  };

  /** 切换武器或近战模式时，精确显示对应的 3D 武器模型 */
  player.setWeaponVisual = function setWeaponVisual() {
    const id = activeWeaponId();
    const isMelee = !id;
    this.parts.weapon.visible = !isMelee;
    for (const [key, entry] of Object.entries(weaponModels)) {
      const active = !isMelee && key === id;
      entry.root.visible = active;
      if (!active && entry.muzzleFlash) entry.muzzleFlash.visible = false;
    }
    if (!isMelee && weaponModels[id]) {
      this.parts.muzzle = weaponModels[id].muzzle;
    } else {
      this.parts.muzzle = rig.rightHandAnchor;
    }
  };

  /** 获取当前枪口（或近战右手）的精确世界坐标 */
  player.getMuzzleWorldPos = function getMuzzleWorldPos(out = new THREE.Vector3()) {
    const id = activeWeaponId();
    const anchor = id && weaponModels[id] ? weaponModels[id].muzzle : rig.rightHandAnchor;
    anchor.updateWorldMatrix(true, false);
    return anchor.getWorldPosition(out);
  };

  /** 触发射击后坐力与枪口闪光 */
  player.triggerRecoil = function triggerRecoil(strength = 1) {
    animState.recoil = Math.min(1.6, animState.recoil + 0.85 * strength);
    animState.muzzleFlashTimer = 0.065;
    const id = activeWeaponId();
    if (id && weaponModels[id] && weaponModels[id].muzzleFlash) {
      weaponModels[id].muzzleFlash.rotation.z = Math.random() * Math.PI * 2;
    }
  };

  /** 触发近战三连击挥拳动画（0 右直拳 / 1 左勾拳 / 2 重上勾拳） */
  player.triggerPunch = function triggerPunch(comboIndex = 0) {
    animState.punchAnim = 1.0;
    animState.punchComboIndex = ((comboIndex % 3) + 3) % 3;
  };

  /** 一局开始时恢复初始状态 */
  player.reset = function reset() {
    this.level = 1;
    this.xp = 0;
    this.crystals = 0;
    this.blueprints = 0;
    this.weaponCores = 0;
    this.bossCores = 0;
    this.equipment = { arm: false, chest: false, leg: false };
    this.weapons = makeWeaponState();
    this.reloadTimer = 0;
    this.reloadWeapon = null;
    this.charging = false;
    this.chargeTime = 0;
    this.punchCooldown = 0;
    this.punchCombo = 0;
    this.punchTimer = 0;
    this.beacon = 1;
    this.alive = true;
    this.invuln = 0;
    this.fireCooldown = 0;
    this.ultimateCooldown = 0;
    this.dashCooldown = 0;
    this.dashTime = 0;
    this.hitFlash = 0;
    this.trailTimer = 0;
    this.maxHp = this.base.maxHp;
    this.atk = this.base.atk;
    this.def = this.base.def;
    this.speed = this.base.speed;
    this.hp = this.maxHp;
    this.pos.set(0, 0, 48);
    this.facing.set(0, 0, -1);
    this.group.rotation.y = Math.PI;
    animState.walkPhase = 0;
    animState.strideAmp = 0;
    animState.recoil = 0;
    animState.muzzleFlashTimer = 0;
    animState.punchAnim = 0;
    animState.punchComboIndex = 0;
    this.setOpacity(1);
    this.setWeaponVisual();
    this.setEquipmentVisuals();
    this.animate(0.016, { moving: false, time: 0 });
  };

  /** 分层关节程序化动画 */
  player.animate = function animate(dt, anim = {}) {
    const safeDt = clamp(dt || 0.016, 0.001, 0.1);
    const k = 1 - Math.exp(-14 * safeDt);
    const {
      moving = false,
      moveSpeedRatio = moving ? 1 : 0,
      moveForward = moving ? 1 : 0,
      moveStrafe = 0,
      aimPitch = 0,
      aiming = false,
      dashing = false,
      reloading = false,
      reloadProgress = 0,
      charging = false,
      chargeRatio = 0,
      melee = this.weapons.activeSlot === 'melee',
      hitFlash = this.hitFlash,
      time = 0,
    } = anim;

    const speedRatio = clamp(moveSpeedRatio, 0, 1.5);
    const targetStride = moving && !dashing ? clamp(speedRatio, 0.25, 1.3) : 0;
    animState.strideAmp += (targetStride - animState.strideAmp) * k;
    animState.aimBlend += ((aiming ? 1 : 0) - animState.aimBlend) * k;
    animState.dashBlend += ((dashing ? 1 : 0) - animState.dashBlend) * k;
    animState.meleeBlend += ((melee ? 1 : 0) - animState.meleeBlend) * k;

    const strideDir = moveForward < -0.25 ? -1 : 1;
    if (animState.strideAmp > 0.02) {
      animState.walkPhase += safeDt * (7.8 + 4.2 * speedRatio) * strideDir;
    }

    animState.recoil = Math.max(0, animState.recoil - safeDt * 7.8);
    animState.muzzleFlashTimer = Math.max(0, animState.muzzleFlashTimer - safeDt);
    animState.punchAnim = Math.max(0, animState.punchAnim - safeDt * 3.6);

    const wp = animState.walkPhase;
    const sa = animState.strideAmp;
    const breath = Math.sin(time * 2.5);
    const pitchClamped = clamp(aimPitch, -0.65, 0.65);

    // 1. 骨盆起伏、奔跑前倾与侧移微倾
    const walkBob = Math.abs(Math.sin(wp)) * 0.065 * sa;
    const idleBob = breath * 0.018 * (1 - sa * 0.7);
    const dashDip = -0.09 * animState.dashBlend;
    rig.pelvis.position.y = 0.96 + walkBob + idleBob + dashDip;
    rig.pelvis.rotation.z = clamp(-moveStrafe * 0.14 * sa, -0.18, 0.18);
    rig.pelvis.rotation.y = Math.sin(wp) * 0.09 * sa;

    // 2. 双腿步态与冲刺姿态
    const lSwing = Math.sin(wp) * 0.68 * sa;
    const rSwing = Math.sin(wp + Math.PI) * 0.68 * sa;
    const lLift = Math.max(0, Math.cos(wp)) * 0.72 * sa;
    const rLift = Math.max(0, Math.cos(wp + Math.PI)) * 0.72 * sa;

    const dashLegBack = 0.52 * animState.dashBlend;
    const dashKneeBend = 0.62 * animState.dashBlend;

    rig.leftHip.rotation.x = -lSwing + dashLegBack;
    rig.leftKnee.rotation.x = lLift + dashKneeBend + 0.06 * (1 - sa);
    rig.rightHip.rotation.x = -rSwing + dashLegBack * 0.75;
    rig.rightKnee.rotation.x = rLift + dashKneeBend * 0.9 + 0.06 * (1 - sa);

    // 3. 上半身瞄准俯仰、冲刺前倾、出拳扭转
    let torsoTwist = -Math.sin(wp) * 0.08 * sa;
    let torsoPitch = -pitchClamped * 0.62 + 0.12 * sa + 0.42 * animState.dashBlend;

    // 4. 手臂姿态：持枪双手姿态 vs 近战拳击架势
    const wId = activeWeaponId();
    const isPistol = wId === 'tracker';
    const mb = animState.meleeBlend;
    const ab = animState.aimBlend;

    // 持枪右臂（举起向前持枪）
    let rShX = -0.78 - 0.14 * ab - animState.recoil * 0.16;
    let rShY = 0.12 + 0.08 * ab;
    let rShZ = -0.08;
    let rElX = -0.78 + 0.12 * ab - animState.recoil * 0.12;

    // 持枪左臂（跨向中线扶护木，手枪时略微收紧）
    let lShX = isPistol ? -0.68 - 0.16 * ab : -0.76 - 0.12 * ab;
    let lShY = isPistol ? -0.45 : -0.58 - 0.1 * ab;
    let lShZ = 0.12;
    let lElX = isPistol ? -0.95 : -0.82;

    // 换弹动作：右手微斜枪身，左手下探取弹匣再上推装填
    if (reloading && !melee) {
      const rp = clamp(reloadProgress, 0, 1);
      const lift = Math.sin(rp * Math.PI);
      rShX += 0.25 * lift;
      rShZ -= 0.22 * lift;
      lShX = -0.35 - 0.55 * Math.sin(clamp((rp - 0.25) / 0.75, 0, 1) * Math.PI);
      lShY = -0.45 * (1 - Math.sin(clamp(rp / 0.45, 0, 1) * Math.PI) * 0.55);
      lElX = -1.15 + 0.35 * Math.sin(rp * Math.PI * 2);
    }

    // 近战拳击基础架势混合
    if (mb > 0.01) {
      const mRShX = -0.62 + breath * 0.04;
      const mRShY = 0.22;
      const mRShZ = -0.18;
      const mRElX = -1.45;
      const mLShX = -0.74 - breath * 0.04;
      const mLShY = -0.26;
      const mLShZ = 0.18;
      const mLElX = -1.35;

      rShX = THREE.MathUtils.lerp(rShX, mRShX, mb);
      rShY = THREE.MathUtils.lerp(rShY, mRShY, mb);
      rShZ = THREE.MathUtils.lerp(rShZ, mRShZ, mb);
      rElX = THREE.MathUtils.lerp(rElX, mRElX, mb);
      lShX = THREE.MathUtils.lerp(lShX, mLShX, mb);
      lShY = THREE.MathUtils.lerp(lShY, mLShY, mb);
      lShZ = THREE.MathUtils.lerp(lShZ, mLShZ, mb);
      lElX = THREE.MathUtils.lerp(lElX, mLElX, mb);
    }

    // 三连击挥拳叠加
    if (animState.punchAnim > 0.001) {
      const swing = Math.sin(animState.punchAnim * Math.PI);
      const idx = animState.punchComboIndex;
      if (idx === 0) {
        // 第 1 拳：右直拳
        torsoTwist += 0.52 * swing;
        rShX -= 0.92 * swing;
        rElX += 1.15 * swing;
        lShX += 0.35 * swing;
      } else if (idx === 1) {
        // 第 2 拳：左摆拳
        torsoTwist -= 0.58 * swing;
        lShX -= 0.85 * swing;
        lShY -= 0.65 * swing;
        lElX += 0.8 * swing;
        rShX += 0.3 * swing;
      } else {
        // 第 3 拳：重型上勾拳
        torsoTwist += 0.68 * swing;
        torsoPitch -= 0.22 * swing;
        rShX -= 1.25 * swing;
        rShZ -= 0.25 * swing;
        rElX += 0.95 * swing;
      }
    }

    rig.upperBody.rotation.x = torsoPitch;
    rig.upperBody.rotation.y = torsoTwist;
    rig.headPivot.rotation.x = -pitchClamped * 0.36 - 0.18 * animState.dashBlend;
    rig.headPivot.rotation.y = -torsoTwist * 0.55;

    rig.rightShoulder.rotation.set(rShX, rShY, rShZ);
    rig.rightElbow.rotation.set(rElX, 0, 0);
    rig.leftShoulder.rotation.set(lShX, lShY, lShZ);
    rig.leftElbow.rotation.set(lElX, 0, 0);

    // 5. 武器后坐力、蓄力震动与枪口火焰
    const jitter = charging && chargeRatio > 0.25 ? (Math.random() - 0.5) * 0.025 * chargeRatio : 0;
    rig.weaponRecoilGroup.position.set(jitter, jitter * 0.6, -0.14 * animState.recoil);
    rig.weaponRecoilGroup.rotation.x = -0.22 * animState.recoil;
    rig.weaponRecoilGroup.rotation.z = reloading && !melee ? Math.sin(clamp(reloadProgress, 0, 1) * Math.PI) * 0.55 : 0;

    if (wId && weaponModels[wId] && weaponModels[wId].muzzleFlash) {
      const mf = weaponModels[wId].muzzleFlash;
      const showFlash = animState.muzzleFlashTimer > 0 && !melee;
      mf.visible = showFlash;
      if (showFlash) {
        const s = 0.75 + (animState.muzzleFlashTimer / 0.065) * 0.65;
        mf.scale.setScalar(s);
      }
    }

    // 6. 磁轨炮蓄力线圈动态辉光
    if (railCoils.length > 0) {
      const cr = wId === 'rail' && charging ? clamp(chargeRatio, 0, 1) : 0;
      for (let i = 0; i < railCoils.length; i += 1) {
        const coil = railCoils[i];
        const wave = 0.5 + 0.5 * Math.sin(time * 14 - i * 1.1);
        coil.material.emissiveIntensity = 1.1 + cr * (2.6 + wave * 1.1);
        const s = 1 + cr * 0.14 * wave;
        coil.scale.set(s, s, 1);
      }
    }

    // 7. 喷射背包尾焰动态变化
    const flameBase = 0.22 + sa * 0.35 + animState.dashBlend * 1.75;
    const flameFlicker = 0.85 + 0.28 * Math.sin(time * 42);
    const alphaScale = currentOpacityAlpha < 0.99 ? currentOpacityAlpha : 1;
    for (let i = 0; i < thrusterFlames.length; i += 1) {
      const f = thrusterFlames[i];
      const scaleY = flameBase * flameFlicker;
      const scaleXZ = 0.65 + animState.dashBlend * 0.55;
      f.scale.set(scaleXZ, scaleY, scaleXZ);
      f.material.color.setHex(animState.dashBlend > 0.25 ? (this.equipment.leg ? 0x5effb8 : 0xffb347) : 0x38e4ff);
      f.material.opacity = clamp(0.35 + sa * 0.25 + animState.dashBlend * 0.55, 0.2, 0.95) * alphaScale;
    }

    // 8. 脚下光环柔和呼吸 + 受击闪白
    this.parts.ring.material.opacity = (0.58 + 0.14 * Math.sin(time * 3.2)) * alphaScale;
    applyStatusTint(tintRecords, hitFlash, false, false, time);
  };

  // 初始化为自然站立姿态
  player.animate(0.016, { moving: false, time: 0 });
  return player;
}

function gunmetalMatHelper() {
  return metalMat(0x2d3b4c, { roughness: 0.38, metalness: 0.62 });
}

// ============================================================
// 敌人 Low-Poly 关节模型构造器（4 大原型 + 精英变体）
// ============================================================

/** 1. 拾荒者（Scavenger）：驼背废土掠夺者 + 尖刺不对称肩甲 + 震荡钉棒 */
function buildScavenger(group) {
  const rust = flatMat(0xc96c38, { roughness: 0.65, metalness: 0.25 });
  const charcoal = flatMat(0x2b2628, { roughness: 0.72, metalness: 0.2 });
  const scrapSteel = metalMat(0x6b7078, { roughness: 0.52, metalness: 0.55 });
  const visorRed = glowMat(0xff382e, 2.3);
  const shockGlow = glowMat(0xff8c2b, 2.0);
  const tintRecords = recordTintMaterials([rust, charcoal, scrapSteel]);

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.82, 0);
  group.add(pelvis);
  addBox(pelvis, 0.66, 0.24, 0.44, 0, 0.04, 0, charcoal);
  addBox(pelvis, 0.5, 0.18, 0.14, 0, -0.02, 0.2, rust);

  // 双腿
  const leftHip = new THREE.Group();
  leftHip.position.set(0.24, -0.04, 0);
  pelvis.add(leftHip);
  addMesh(leftHip, new THREE.CylinderGeometry(0.14, 0.11, 0.38, 6), charcoal, [0, -0.19, 0]);
  const leftKnee = new THREE.Group();
  leftKnee.position.set(0, -0.38, 0);
  leftHip.add(leftKnee);
  addBox(leftKnee, 0.2, 0.34, 0.22, 0, -0.18, 0.02, rust);
  addBox(leftKnee, 0.24, 0.14, 0.34, 0, -0.37, 0.06, charcoal);

  const rightHip = new THREE.Group();
  rightHip.position.set(-0.24, -0.04, 0);
  pelvis.add(rightHip);
  addMesh(rightHip, new THREE.CylinderGeometry(0.14, 0.11, 0.38, 6), charcoal, [0, -0.19, 0]);
  const rightKnee = new THREE.Group();
  rightKnee.position.set(0, -0.38, 0);
  rightHip.add(rightKnee);
  addBox(rightKnee, 0.2, 0.34, 0.22, 0, -0.18, 0.02, scrapSteel);
  addBox(rightKnee, 0.24, 0.14, 0.34, 0, -0.37, 0.06, charcoal);

  // 驼背上半身
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.12, 0.04);
  upperBody.rotation.x = 0.24;
  pelvis.add(upperBody);

  addBox(upperBody, 0.86, 0.72, 0.54, 0, 0.38, 0, rust);
  // 废金属交叉护胸带与背部废料包
  addBox(upperBody, 0.9, 0.14, 0.58, 0, 0.44, 0, charcoal, [0, 0, 0.28]);
  addBox(upperBody, 0.56, 0.46, 0.32, 0, 0.44, -0.36, scrapSteel, [-0.15, 0, 0]);
  addMesh(upperBody, new THREE.CylinderGeometry(0.08, 0.08, 0.38, 6), rust, [0.22, 0.62, -0.4], [0, 0, -0.25]);

  // 头部 + 猩红护目镜
  const head = new THREE.Group();
  head.position.set(0, 0.8, 0.14);
  upperBody.add(head);
  addMesh(head, new THREE.DodecahedronGeometry(0.28, 0), charcoal, [0, 0.18, 0], [0, 0.4, 0], [1.0, 0.95, 1.05]);
  addBox(head, 0.34, 0.14, 0.14, 0, 0.16, 0.22, scrapSteel);
  for (const sx of [-0.1, 0.1]) {
    addMesh(head, new THREE.CylinderGeometry(0.068, 0.068, 0.08, 6), visorRed, [sx, 0.2, 0.26], [Math.PI / 2, 0, 0]);
  }
  addBox(head, 0.18, 0.12, 0.14, 0, 0.06, 0.24, charcoal);

  // 左臂（巨大不对称尖刺废铁肩甲）
  const leftArm = new THREE.Group();
  leftArm.position.set(0.56, 0.62, 0.04);
  upperBody.add(leftArm);
  addMesh(leftArm, new THREE.DodecahedronGeometry(0.25, 0), rust, [0.06, 0.06, 0], [0, 0, -0.25], [1.2, 0.95, 1.15]);
  for (let i = 0; i < 3; i += 1) {
    addMesh(leftArm, new THREE.ConeGeometry(0.055, 0.28, 5), scrapSteel, [0.16, 0.24 - i * 0.04, -0.1 + i * 0.1], [0, 0, -0.55]);
  }
  addBox(leftArm, 0.22, 0.62, 0.22, 0.02, -0.32, 0.04, charcoal, [-0.25, 0, 0.1]);

  // 右臂 + 尖刺震荡大棒
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.56, 0.62, 0.04);
  upperBody.add(rightArm);
  addMesh(rightArm, new THREE.OctahedronGeometry(0.16, 0), scrapSteel, [-0.04, 0.04, 0]);
  addBox(rightArm, 0.22, 0.62, 0.22, -0.02, -0.32, 0.06, charcoal, [-0.35, 0, -0.08]);

  const club = new THREE.Group();
  club.position.set(-0.04, -0.56, 0.24);
  club.rotation.x = Math.PI / 2 - 0.35;
  rightArm.add(club);
  addMesh(club, new THREE.CylinderGeometry(0.06, 0.05, 0.45, 6), charcoal, [0, 0.15, 0]);
  addMesh(club, new THREE.CylinderGeometry(0.14, 0.09, 0.72, 6), scrapSteel, [0, 0.68, 0]);
  addMesh(club, new THREE.TorusGeometry(0.135, 0.024, 5, 6), shockGlow, [0, 0.74, 0], [Math.PI / 2, 0, 0]);
  for (let a = 0; a < 6; a += 1) {
    const ang = (a / 6) * Math.PI * 2;
    addMesh(
      club,
      new THREE.ConeGeometry(0.042, 0.2, 4),
      rust,
      [Math.cos(ang) * 0.16, 0.72 + (a % 2) * 0.14, Math.sin(ang) * 0.16],
      [Math.sin(ang) * 1.4, 0, -Math.cos(ang) * 1.4],
    );
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 1.04, 0);
  club.add(muzzle);

  return {
    shatterColor: 0xc96c38,
    tintRecords,
    muzzle,
    rig: { pelvis, upperBody, head, leftHip, leftKnee, rightHip, rightKnee, leftArm, rightArm, club },
  };
}

/** 2. 矩阵守卫（Guard）& 精英矩阵守卫（Elite）：高大钴蓝科幻步兵 + 六边形能量防爆盾 + 等离子卡宾 */
function buildGuard(group, elite = false) {
  const cobalt = flatMat(elite ? 0x2a3b75 : 0x33487d, { roughness: 0.4, metalness: 0.48 });
  const slate = metalMat(0x242c44, { roughness: 0.46, metalness: 0.56 });
  const trimMat = elite
    ? metalMat(0xffb84d, { roughness: 0.28, metalness: 0.75 })
    : metalMat(0x5a72a8, { roughness: 0.4, metalness: 0.55 });
  const energyColor = elite ? 0xffb84d : 0x8f7dff;
  const energyGlow = glowMat(energyColor, elite ? 2.4 : 1.9);
  const shieldGlass = glassMat(energyColor, elite ? 0.56 : 0.48, elite ? 1.65 : 1.35);
  const tintRecords = recordTintMaterials([cobalt, slate, trimMat]);

  const pelvis = new THREE.Group();
  pelvis.position.set(0, 0.98, 0);
  group.add(pelvis);
  addBox(pelvis, 0.7, 0.24, 0.46, 0, 0.04, 0, slate);
  addBox(pelvis, 0.26, 0.24, 0.16, 0, -0.02, 0.22, trimMat);

  // 双腿
  function makeGuardLeg(sx) {
    const hip = new THREE.Group();
    hip.position.set(sx * 0.23, -0.04, 0);
    pelvis.add(hip);
    addBox(hip, 0.28, 0.46, 0.3, 0, -0.22, 0, slate);
    addBox(hip, 0.14, 0.34, 0.24, sx * 0.1, -0.2, 0.04, cobalt);
    const knee = new THREE.Group();
    knee.position.set(0, -0.46, 0);
    hip.add(knee);
    addBox(knee, 0.26, 0.44, 0.28, 0, -0.22, 0.02, cobalt);
    addBox(knee, 0.18, 0.14, 0.12, 0, 0.0, 0.14, trimMat);
    addBox(knee, 0.3, 0.16, 0.42, 0, -0.45, 0.06, slate);
    return { hip, knee };
  }
  const leftLeg = makeGuardLeg(1);
  const rightLeg = makeGuardLeg(-1);

  // 上半身
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.16, 0);
  pelvis.add(upperBody);

  addBox(upperBody, 0.88, 0.92, 0.58, 0, 0.48, 0, cobalt);
  addBox(upperBody, 0.68, 0.44, 0.14, 0, 0.6, 0.28, slate, [-0.1, 0, 0]);
  // 发光能量肋条与胸口核心
  for (let i = 0; i < 3; i += 1) {
    addBox(upperBody, 0.52 - i * 0.08, 0.055, 0.08, 0, 0.66 - i * 0.14, 0.34, energyGlow);
  }
  if (elite) {
    // 精英肩部镀金能量翼与微型肩炮
    addBox(upperBody, 0.96, 0.16, 0.64, 0, 0.86, 0, trimMat);
    const pod = new THREE.Group();
    pod.position.set(-0.44, 1.08, -0.06);
    addBox(pod, 0.24, 0.22, 0.46, 0, 0, 0.06, slate);
    addBox(pod, 0.26, 0.07, 0.4, 0, 0.11, 0.06, trimMat);
    addMesh(pod, new THREE.CylinderGeometry(0.065, 0.065, 0.12, 6), energyGlow, [0, 0, 0.3], [Math.PI / 2, 0, 0]);
    upperBody.add(pod);
  }

  // 头盔
  const head = new THREE.Group();
  head.position.set(0, 0.98, 0);
  upperBody.add(head);
  addBox(head, 0.46, 0.44, 0.48, 0, 0.22, 0, cobalt);
  addBox(head, 0.48, 0.12, 0.5, 0, 0.42, -0.02, trimMat);
  addBox(head, 0.38, 0.11, 0.08, 0, 0.24, 0.25, energyGlow);
  if (elite) {
    // 精英镀金王冠角饰
    for (const sx of [-0.22, 0.22]) {
      addMesh(head, new THREE.ConeGeometry(0.075, 0.42, 4), trimMat, [sx, 0.54, 0.08], [0.22, 0, sx > 0 ? -0.35 : 0.35]);
    }
    addMesh(head, new THREE.OctahedronGeometry(0.09, 0), energyGlow, [0, 0.52, 0.18]);
  }

  // 左臂 + 半透明六边形能量防爆盾
  const leftArm = new THREE.Group();
  leftArm.position.set(0.6, 0.78, 0.04);
  upperBody.add(leftArm);
  addMesh(leftArm, new THREE.DodecahedronGeometry(0.24, 0), trimMat, [0.06, 0.04, 0], [0, 0, -0.2], [1.1, 0.95, 1.1]);
  addBox(leftArm, 0.24, 0.68, 0.26, 0.04, -0.34, 0.06, slate, [-0.45, 0, 0]);

  const shield = new THREE.Group();
  shield.position.set(0.24, -0.32, 0.34);
  shield.rotation.y = 0.28;
  leftArm.add(shield);

  const shieldRadius = elite ? 0.88 : 0.72;
  const hexPane = addMesh(
    shield,
    new THREE.CylinderGeometry(shieldRadius, shieldRadius, 0.04, 6),
    shieldGlass,
    [0, 0, 0],
    [Math.PI / 2, Math.PI / 6, 0],
  );
  hexPane.userData.noShadow = true;
  // 六边形发光外框
  addMesh(shield, new THREE.TorusGeometry(shieldRadius * 0.96, 0.048, 5, 6), energyGlow, [0, 0, 0], [0, 0, Math.PI / 6]);
  addMesh(shield, new THREE.CylinderGeometry(0.18, 0.14, 0.12, 6), slate, [0, 0, 0.03], [Math.PI / 2, 0, 0]);
  addMesh(shield, new THREE.OctahedronGeometry(0.11, 0), energyGlow, [0, 0, 0.09]);
  if (elite) {
    // 精英翼状扩展能量盾侧翼
    for (const sy of [-1, 1]) {
      const wing = addBox(shield, 0.34, 0.52, 0.04, 0.86, sy * 0.22, -0.06, shieldGlass, [0, -0.28, sy * -0.18]);
      wing.userData.noShadow = true;
    }
  }

  // 右臂 + 等离子卡宾步枪
  const rightArm = new THREE.Group();
  rightArm.position.set(-0.6, 0.78, 0.04);
  upperBody.add(rightArm);
  addMesh(rightArm, new THREE.DodecahedronGeometry(0.24, 0), trimMat, [-0.06, 0.04, 0], [0, 0, 0.2], [1.1, 0.95, 1.1]);
  addBox(rightArm, 0.24, 0.66, 0.26, -0.04, -0.32, 0.14, slate, [-0.85, 0, 0]);

  const gun = new THREE.Group();
  gun.position.set(-0.08, -0.42, 0.42);
  rightArm.add(gun);
  addBox(gun, 0.16, 0.22, 0.84, 0, 0, 0.22, slate);
  addBox(gun, 0.18, 0.06, 0.74, 0, 0.08, 0.26, energyGlow);
  addMesh(gun, new THREE.CylinderGeometry(0.065, 0.075, 0.36, 6), cobalt, [0, 0.02, 0.76], [Math.PI / 2, 0, 0]);
  addMesh(gun, new THREE.OctahedronGeometry(0.08, 0), energyGlow, [0, 0.02, 0.96]);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.02, 1.02);
  gun.add(muzzle);

  return {
    shatterColor: elite ? 0xffb84d : 0x7a6bff,
    tintRecords,
    muzzle,
    rig: {
      pelvis,
      upperBody,
      head,
      leftHip: leftLeg.hip,
      leftKnee: leftLeg.knee,
      rightHip: rightLeg.hip,
      rightKnee: rightLeg.knee,
      leftArm,
      rightArm,
      shield,
      hexPane,
      gun,
    },
  };
}

/** 3. 猎犬（Hound）：四足机械掠食者 + 分节刀锋尾 + 狂暴高亮背刺 */
function buildHound(group) {
  const crimson = flatMat(0xb83038, { roughness: 0.42, metalness: 0.38 });
  const obsidian = metalMat(0x221c22, { roughness: 0.5, metalness: 0.52 });
  const jointMat = metalMat(0x4d4854, { roughness: 0.45, metalness: 0.58 });
  const eyeGlow = glowMat(0xff3030, 2.5);
  const tintRecords = recordTintMaterials([crimson, obsidian, jointMat]);

  const body = new THREE.Group();
  body.position.set(0, 0.82, 0);
  group.add(body);

  // 掠食者前宽后窄躯干
  addBox(body, 0.76, 0.5, 0.72, 0, 0.08, 0.24, crimson);
  addBox(body, 0.54, 0.38, 0.68, 0, 0.02, -0.34, obsidian);
  addBox(body, 0.62, 0.22, 0.48, 0, 0.22, -0.26, crimson, [-0.14, 0, 0]);
  // 侧面散热鳍
  for (const sx of [-0.4, 0.4]) {
    addBox(body, 0.08, 0.22, 0.36, sx, 0.06, 0.26, obsidian);
  }

  // 机械犬首 + 可张合下颌 + 发光红眼
  const head = new THREE.Group();
  head.position.set(0, 0.18, 0.68);
  body.add(head);
  addBox(head, 0.48, 0.34, 0.44, 0, 0.06, 0.14, crimson);
  addBox(head, 0.3, 0.18, 0.38, 0, 0.04, 0.44, obsidian);
  // 下颌
  const jaw = new THREE.Group();
  jaw.position.set(0, -0.08, 0.22);
  head.add(jaw);
  addBox(jaw, 0.26, 0.1, 0.36, 0, -0.02, 0.18, obsidian);
  addBox(jaw, 0.2, 0.05, 0.24, 0, 0.02, 0.22, eyeGlow);
  // 双眼与后掠耳鳍
  for (const sx of [-0.15, 0.15]) {
    addBox(head, 0.11, 0.06, 0.08, sx, 0.12, 0.36, eyeGlow, [0, sx > 0 ? 0.25 : -0.25, 0]);
    addMesh(head, new THREE.ConeGeometry(0.065, 0.28, 4), crimson, [sx * 1.2, 0.28, 0.0], [-0.55, 0, sx > 0 ? -0.25 : 0.25]);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.0, 0.65);
  head.add(muzzle);

  // 4 根背部能量背刺（狂暴时高亮橙红）
  const spines = [];
  for (let i = 0; i < 4; i += 1) {
    const spMat = glowMat(0xff4238, 1.5);
    const sp = addMesh(
      body,
      new THREE.ConeGeometry(0.095 - i * 0.01, 0.38 - i * 0.03, 5),
      spMat,
      [0, 0.42 - i * 0.02, 0.42 - i * 0.28],
      [-0.35, 0, 0],
    );
    spines.push(sp);
  }

  // 四条独立关节腿（fl, fr, bl, br）
  function makeQuadLeg(x, z, isFront) {
    const leg = new THREE.Group();
    leg.position.set(x, -0.06, z);
    body.add(leg);
    addMesh(leg, new THREE.OctahedronGeometry(0.12, 0), jointMat, [0, 0, 0]);
    addBox(leg, 0.17, 0.42, 0.18, 0, -0.2, isFront ? 0.04 : -0.04, crimson, [isFront ? -0.18 : 0.24, 0, 0]);
    const lower = new THREE.Group();
    lower.position.set(0, -0.38, isFront ? 0.08 : -0.08);
    leg.add(lower);
    addBox(lower, 0.13, 0.4, 0.14, 0, -0.19, 0, obsidian, [isFront ? 0.15 : -0.18, 0, 0]);
    addBox(lower, 0.18, 0.09, 0.24, 0, -0.38, 0.06, jointMat);
    return { hip: leg, lower };
  }
  const fl = makeQuadLeg(0.38, 0.42, true);
  const fr = makeQuadLeg(-0.38, 0.42, true);
  const bl = makeQuadLeg(0.34, -0.48, false);
  const br = makeQuadLeg(-0.34, -0.48, false);

  // 分节刀锋机械尾
  const tailBase = new THREE.Group();
  tailBase.position.set(0, 0.16, -0.66);
  body.add(tailBase);
  addMesh(tailBase, new THREE.CylinderGeometry(0.055, 0.08, 0.36, 5), obsidian, [0, 0.06, -0.16], [-1.15, 0, 0]);

  const tailMid = new THREE.Group();
  tailMid.position.set(0, 0.14, -0.32);
  tailBase.add(tailMid);
  addMesh(tailMid, new THREE.CylinderGeometry(0.045, 0.06, 0.36, 5), crimson, [0, 0.08, -0.16], [-1.05, 0, 0]);

  const tailTip = new THREE.Group();
  tailTip.position.set(0, 0.16, -0.32);
  tailMid.add(tailTip);
  addMesh(tailTip, new THREE.ConeGeometry(0.09, 0.42, 4), eyeGlow, [0, 0.06, -0.18], [-1.25, 0, 0], [0.45, 1, 1.3]);

  return {
    shatterColor: 0xd93b44,
    tintRecords,
    muzzle,
    rig: { body, head, jaw, fl, fr, bl, br, spines, tailBase, tailMid, tailTip },
  };
}

/** 4. Boss：重装机甲·零号（约 6.2u 高的反关节重装攻城机甲 + 旋转核心环 + 可展开背挂导弹舱） */
function buildBoss(group) {
  const titanium = flatMat(0x3c3459, { roughness: 0.42, metalness: 0.5 });
  const gunmetal = metalMat(0x222434, { roughness: 0.44, metalness: 0.65 });
  const hazardWhite = flatMat(0xedf2f7, { roughness: 0.38, metalness: 0.25 });
  const crimsonGlow = glowMat(0xff2e4c, 2.5);
  const coreHot = glowMat(0xff6b7a, 3.0);
  const tintRecords = recordTintMaterials([titanium, gunmetal, hazardWhite]);

  // ---------- 骨盆与双反关节重型机甲腿 ----------
  const pelvis = new THREE.Group();
  pelvis.position.set(0, 2.35, 0);
  group.add(pelvis);

  addBox(pelvis, 2.4, 0.72, 1.65, 0, 0, 0, gunmetal);
  addBox(pelvis, 1.1, 0.65, 0.5, 0, -0.15, 0.78, titanium);
  addBox(pelvis, 0.85, 0.16, 0.14, 0, -0.05, 1.04, hazardWhite);

  function buildReverseLeg(sx) {
    const hip = new THREE.Group();
    hip.position.set(sx * 1.18, -0.12, 0);
    pelvis.add(hip);
    addMesh(hip, new THREE.CylinderGeometry(0.45, 0.45, 0.42, 6), gunmetal, [0, 0, 0], [0, 0, Math.PI / 2]);

    // 大腿前斜
    const upperLeg = new THREE.Group();
    hip.add(upperLeg);
    addBox(upperLeg, 0.78, 1.25, 0.88, sx * 0.12, -0.52, 0.26, titanium, [-0.42, 0, 0]);
    addBox(upperLeg, 0.82, 0.2, 0.65, sx * 0.12, -0.35, 0.42, hazardWhite, [-0.42, 0, 0]);

    // 反关节膝盖（向后折）
    const knee = new THREE.Group();
    knee.position.set(sx * 0.12, -1.04, 0.5);
    upperLeg.add(knee);
    addMesh(knee, new THREE.OctahedronGeometry(0.46, 0), gunmetal, [0, 0, 0]);

    // 反关节小腿（向后下方延伸）
    const shin = new THREE.Group();
    knee.add(shin);
    addBox(shin, 0.62, 1.38, 0.68, 0, -0.6, -0.22, gunmetal, [0.32, 0, 0]);
    addBox(shin, 0.7, 0.78, 0.3, 0, -0.56, 0.12, titanium, [0.32, 0, 0]);
    addBox(shin, 0.16, 0.75, 0.16, sx * 0.34, -0.58, -0.1, crimsonGlow, [0.32, 0, 0]);

    // 三趾重型攻城足
    const foot = new THREE.Group();
    foot.position.set(0, -1.14, -0.42);
    shin.add(foot);
    addBox(foot, 1.05, 0.34, 1.1, 0, 0.08, 0.12, gunmetal);
    // 前双趾 + 后踵刺
    for (const tx of [-0.34, 0.34]) {
      addBox(foot, 0.32, 0.26, 0.62, tx, 0.04, 0.72, titanium, [0.15, 0, 0]);
    }
    addBox(foot, 0.44, 0.28, 0.56, 0, 0.05, -0.55, titanium, [-0.2, 0, 0]);

    return { hip, upperLeg, knee, shin, foot };
  }
  const leftLeg = buildReverseLeg(1);
  const rightLeg = buildReverseLeg(-1);

  // ---------- 巨型倾斜机甲上半身 ----------
  const upperBody = new THREE.Group();
  upperBody.position.set(0, 0.38, 0);
  pelvis.add(upperBody);

  // 宽阔五边形重装甲躯干
  addBox(upperBody, 3.3, 2.35, 2.15, 0, 1.35, 0, titanium);
  addBox(upperBody, 2.9, 0.55, 2.25, 0, 2.48, -0.05, gunmetal);
  // 警示白色条纹装甲
  addBox(upperBody, 2.8, 0.2, 0.14, 0, 2.15, 1.1, hazardWhite);
  addBox(upperBody, 2.5, 0.16, 0.14, 0, 0.55, 1.1, hazardWhite);
  for (const sx of [-1.25, 1.25]) {
    addBox(upperBody, 0.48, 1.45, 0.24, sx, 1.38, 1.06, gunmetal);
    addBox(upperBody, 0.12, 1.1, 0.12, sx, 1.38, 1.18, crimsonGlow);
  }

  // 胸口炽红矩阵反应核心 + 双反向旋转约束环
  const coreGroup = new THREE.Group();
  coreGroup.position.set(0, 1.42, 1.12);
  upperBody.add(coreGroup);
  addMesh(coreGroup, new THREE.CylinderGeometry(0.86, 0.96, 0.28, 8), gunmetal, [0, 0, -0.04], [Math.PI / 2, 0, 0]);
  const core = addMesh(coreGroup, new THREE.IcosahedronGeometry(0.58, 0), coreHot, [0, 0, 0.12]);
  const coreRing1 = addMesh(coreGroup, new THREE.TorusGeometry(0.76, 0.065, 5, 8), crimsonGlow, [0, 0, 0.12]);
  const coreRing2 = addMesh(coreGroup, new THREE.TorusGeometry(0.92, 0.05, 5, 8), hazardWhite, [0, 0, 0.08], [0.25, 0.2, 0]);
  const coreLight = new THREE.PointLight(0xff3b5c, 28, 16, 2);
  coreLight.position.set(0, 0.1, 1.1);
  coreGroup.add(coreLight);

  // 沉肩式机甲头部/传感器炮塔
  const head = new THREE.Group();
  head.position.set(0, 2.75, 0.18);
  upperBody.add(head);
  addBox(head, 1.25, 0.84, 1.2, 0, 0.36, 0, titanium);
  addBox(head, 0.92, 0.22, 0.14, 0, 0.42, 0.62, crimsonGlow);
  addBox(head, 1.32, 0.16, 0.95, 0, 0.78, -0.06, hazardWhite);
  for (const sx of [-0.55, 0.55]) {
    addMesh(head, new THREE.CylinderGeometry(0.04, 0.06, 0.72, 5), gunmetal, [sx, 0.95, -0.25], [-0.25, 0, sx > 0 ? -0.15 : 0.15]);
  }

  // 双肩重型斜切装甲 + 可展开背挂导弹荚（2/3 阶段打开并高亮）
  const dorsalPods = [];
  const podGlows = [];
  for (const sx of [-1, 1]) {
    // 巨大肩甲护盾
    addBox(upperBody, 1.35, 1.1, 1.85, sx * 2.15, 2.2, 0, titanium, [0, 0, sx * -0.22]);
    addBox(upperBody, 1.4, 0.18, 1.45, sx * 2.22, 2.58, 0.04, hazardWhite, [0, 0, sx * -0.22]);

    const podPivot = new THREE.Group();
    podPivot.position.set(sx * 1.45, 2.78, -0.42);
    upperBody.add(podPivot);
    addBox(podPivot, 0.96, 0.76, 1.1, 0, 0.34, 0, gunmetal);
    addBox(podPivot, 1.0, 0.16, 1.05, 0, 0.72, 0, titanium);
    for (const mx of [-0.26, 0, 0.26]) {
      for (const my of [0.18, 0.46]) {
        const tipMat = glowMat(0xff4258, 1.6);
        const tip = addMesh(podPivot, new THREE.ConeGeometry(0.095, 0.24, 5), tipMat, [mx, my, 0.56], [Math.PI / 2, 0, 0]);
        podGlows.push(tip);
      }
    }
    dorsalPods.push(podPivot);
  }

  // 右臂（-X）：重型双管等离子加农炮臂
  const rightArm = new THREE.Group();
  rightArm.position.set(-2.35, 1.88, 0.06);
  upperBody.add(rightArm);
  addBox(rightArm, 0.85, 1.3, 0.88, -0.25, -0.68, 0, gunmetal);
  // 炮身主体
  const cannon = new THREE.Group();
  cannon.position.set(-0.28, -1.25, 0.42);
  rightArm.add(cannon);
  addBox(cannon, 0.96, 0.92, 1.65, 0, 0, 0.3, titanium);
  addBox(cannon, 1.0, 0.18, 1.2, 0, 0.44, 0.22, hazardWhite);
  // 双管炮管
  for (const bx of [-0.24, 0.24]) {
    addMesh(cannon, new THREE.CylinderGeometry(0.16, 0.2, 1.55, 6), gunmetal, [bx, 0, 1.5], [Math.PI / 2, 0, 0]);
    addMesh(cannon, new THREE.CylinderGeometry(0.18, 0.18, 0.16, 6), crimsonGlow, [bx, 0, 2.25], [Math.PI / 2, 0, 0]);
  }
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, 2.38);
  cannon.add(muzzle);

  // 左臂（+X）：液压重型攻城铁拳
  const leftArm = new THREE.Group();
  leftArm.position.set(2.35, 1.88, 0.06);
  upperBody.add(leftArm);
  addBox(leftArm, 0.85, 1.35, 0.88, 0.25, -0.7, 0, gunmetal);
  addBox(leftArm, 1.05, 1.15, 1.15, 0.28, -1.78, 0.16, titanium);
  addBox(leftArm, 1.1, 0.22, 0.9, 0.28, -1.35, 0.18, hazardWhite);
  // 发光液压拳指节
  for (const kz of [-0.26, 0.05, 0.36]) {
    addBox(leftArm, 0.32, 0.32, 0.22, 0.3, -2.35, 0.26 + kz * 0.7, crimsonGlow);
  }

  // 背部双喷射推进器
  const thrusterFlames = [];
  for (const sx of [-0.88, 0.88]) {
    addMesh(upperBody, new THREE.CylinderGeometry(0.36, 0.52, 1.35, 6), gunmetal, [sx, 1.65, -1.32], [0.2, 0, 0]);
    const fMat = new THREE.MeshBasicMaterial({
      color: 0xff4d4d,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.25, 6), fMat);
    flame.position.set(sx, 0.5, -1.52);
    flame.rotation.x = Math.PI + 0.2;
    flame.userData.noShadow = true;
    upperBody.add(flame);
    thrusterFlames.push(flame);
  }

  // 矩阵力场护盾（双层半透明二十面体 + 发光线框外壳，默认隐藏）
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 2.8, 0);
  shieldGroup.visible = false;
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0x38dcff,
    emissive: 0x6c8cff,
    emissiveIntensity: 1.5,
    flatShading: true,
    roughness: 0.16,
    metalness: 0.22,
    transparent: true,
    opacity: 0.26,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const shieldDome = new THREE.Mesh(new THREE.IcosahedronGeometry(3.8, 1), shieldMat);
  shieldDome.userData.noShadow = true;
  shieldGroup.add(shieldDome);

  const shieldWireMat = new THREE.MeshBasicMaterial({
    color: 0x8ef2ff,
    wireframe: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const shieldWire = new THREE.Mesh(new THREE.IcosahedronGeometry(3.86, 1), shieldWireMat);
  shieldWire.userData.noShadow = true;
  shieldGroup.add(shieldWire);
  group.add(shieldGroup);

  return {
    shatterColor: 0xff3b5c,
    tintRecords,
    muzzle,
    rig: {
      pelvis,
      upperBody,
      head,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      cannon,
      core,
      coreRing1,
      coreRing2,
      coreLight,
      dorsalPods,
      podGlows,
      thrusterFlames,
      shieldGroup,
      shieldMat,
      shieldWireMat,
    },
  };
}

/** 根据出生点数据创建一个敌人对象（Low-Poly 关节模型 + 数值 + 血条 + 动画方法） */
export function createEnemy(scene, spawn) {
  const def = ENEMY_TYPES[spawn.type];
  if (!def) throw new Error(`未知敌人类型：${spawn.type}`);

  const isBoss = spawn.type === 'boss';
  const elite = Boolean(spawn.elite) && !isBoss;
  const bounty = Boolean(spawn.bounty);
  const maxTier = SPAWNER_RULES.maxTier || 6;
  const spawnTier = isBoss ? 0 : clamp(Math.round(spawn.tier || 0), 0, maxTier);
  const rank = isBoss ? 4 : elite ? 3 : bounty ? 2 : 1;
  const scale = (isBoss ? 0.96 : elite ? 1.32 : 1) * (1 + spawnTier * 0.025);
  const baseName = spawn.name || def.name;
  const tierSuffix = spawnTier >= maxTier
    ? ' [满阶]'
    : spawnTier > 0
      ? ` · 强+${spawnTier}`
      : '';
  const enemyName = `${baseName}${tierSuffix}`;

  const group = new THREE.Group();
  let built;
  if (spawn.type === 'scavenger') built = buildScavenger(group);
  else if (spawn.type === 'guard') built = buildGuard(group, elite);
  else if (spawn.type === 'hound') built = buildHound(group);
  else built = buildBoss(group);

  setShadows(group);

  // 头顶专属称呼：深海蓝高对比底板 + 明亮描边，确保白天教室投影清晰可读
  const nameStyles = {
    1: { color: '#f0faff', border: 'rgba(110, 220, 255, 0.85)', height: 0.86 },
    2: { color: '#fff3b8', border: 'rgba(255, 210, 96, 0.95)', height: 0.96 },
    3: { color: '#ffe5a8', border: 'rgba(255, 184, 77, 0.98)', height: 1.04 },
    4: { color: '#ffe0e6', border: 'rgba(255, 77, 109, 0.98)', height: 1.48 },
  };
  const nameStyle = nameStyles[rank];
  const nameTag = makeLabelSprite(enemyName, {
    height: nameStyle.height,
    border: nameStyle.border,
    color: nameStyle.color,
    fontSize: rank === 4 ? 60 : 48,
    paddingX: 22,
    paddingY: 9,
    background: 'rgba(8, 18, 30, 0.88)',
  });
  nameTag.position.set(0, def.height + (isBoss ? 1.85 : elite ? 1.5 : 1.15), 0);
  group.add(nameTag);

  // 血条（Boss 同时显示在顶部 HUD，这里隐藏 3D 血条）
  const bar = makeHealthBar(isBoss ? 4.4 : elite ? 2.4 : 1.7, isBoss ? 0.32 : 0.2);
  bar.sprite.position.set(0, def.height + 0.75, 0);
  bar.sprite.visible = !isBoss;
  group.add(bar.sprite);

  group.position.set(spawn.x, 0, spawn.z);
  group.scale.setScalar(scale);
  if (isBoss) group.rotation.y = 0;
  scene.add(group);

  // 悬赏目标（固定命名怪）比普通副本略强；刷怪笼随波次递增但有顶点封顶
  const bountyHp = bounty && !isBoss ? 1.2 : 1;
  const bountyAtk = bounty && !isBoss ? 1.12 : 1;
  const bountyXp = bounty && !isBoss ? 1.4 : 1;
  const bountyCrystals = bounty && !isBoss ? 1.5 : 1;
  const tierHpMult = 1 + spawnTier * (SPAWNER_RULES.hpPerTier || 0.14);
  const tierAtkMult = 1 + spawnTier * (SPAWNER_RULES.atkPerTier || 0.10);
  const tierDefAdd = Math.floor(spawnTier / 2) * (SPAWNER_RULES.defPerTwoTiers || 1);
  const tierCrystalMult = 1 + spawnTier * (SPAWNER_RULES.crystalPerTier || 0.18);
  const tierXpMult = 1 + spawnTier * (SPAWNER_RULES.xpPerTier || 0.12);
  const hp = Math.round(def.hp * (elite ? 2.2 : 1) * bountyHp * tierHpMult);

  const enemy = {
    key: spawn.type,
    type: spawn.type,
    name: enemyName,
    baseName,
    spawnTier,
    isBoss,
    elite,
    bounty,
    rank,
    shatterColor: built.shatterColor,
    group,
    rig: built.rig,
    muzzle: built.muzzle,
    pos: group.position,
    home: { x: spawn.x, z: spawn.z },
    hp,
    maxHp: hp,
    atk: Math.round(def.atk * (elite ? 1.35 : 1) * bountyAtk * tierAtkMult),
    def: def.def + (elite ? 2 : 0) + tierDefAdd,
    speed: def.speed,
    radius: def.radius * (elite ? 1.2 : 1) * (1 + spawnTier * 0.02),
    xp: Math.round(def.xp * (elite ? 2.2 : 1) * bountyXp * tierXpMult),
    crystals: Math.round(def.crystals * (elite ? 2.3 : 1) * bountyCrystals * tierCrystalMult),
    aggroRange: def.aggroRange,
    attackRange: def.attackRange,
    attackCooldown: def.attackCooldown,
    preferredRange: def.preferredRange || 0,
    ranged: Boolean(def.ranged),
    dasher: Boolean(def.dasher),
    dashMultiplier: def.dashMultiplier || 1,
    leaper: Boolean(def.leaper),
    leapMultiplier: def.leapMultiplier || 1,
    leapCooldown: def.leapCooldown || 4,
    leapDuration: def.leapDuration || 0.4,
    burst: Boolean(def.burst),
    burstCount: def.burstCount || 3,
    burstSpread: def.burstSpread || 0.2,
    burstCooldown: def.burstCooldown || 5.5,
    enrage: Boolean(def.enrage),
    enrageThreshold: def.enrageThreshold || 0.4,
    enrageSpeed: def.enrageSpeed || 1.3,
    enrageCooldown: def.enrageCooldown || 0.8,
    height: def.height,
    baseScale: scale,
    bar,
    barBaseWidth: bar.sprite.scale.x,
    barBaseHeight: bar.sprite.scale.y,
    nameTag,
    nameTagBaseWidth: nameTag.scale.x,
    nameTagBaseHeight: nameTag.scale.y,
    attackTimer: isBoss ? 2.2 : 0.6 + Math.random() * 0.9,
    dashTimer: 1.2 + Math.random() * 1.8,
    dashTime: 0,
    dashing: false,
    leapTimer: 1.5 + Math.random() * 1.5,
    leaping: false,
    leapTime: 0,
    burstTimer: isBoss ? 5 : 2.5 + Math.random() * 2.0,
    strafeDir: Math.random() < 0.5 ? 1 : -1,
    aggro: false,
    active: false,
    phase: 1,
    hitFlash: 0,
    attackAnim: 0,
    burnTime: 0,
    burnDps: 0,
    burnTick: 0,
    slowTime: 0,
    slowFactor: 1,
    enraged: false,
    alive: true,
    cage: spawn.cage || null,
  };

  let walkPhase = Math.random() * Math.PI * 2;
  let strideAmp = 0;

  /** 触发攻击挥击 / 射击后坐 / Boss 重击动画 */
  enemy.triggerAttackAnim = function triggerAttackAnim() {
    this.attackAnim = 1.0;
  };

  /** 获取远程敌人枪口或 Boss 炮口/近战武器尖端的世界坐标 */
  enemy.getMuzzleWorldPos = function getMuzzleWorldPos(out = new THREE.Vector3()) {
    if (this.muzzle) {
      this.muzzle.updateWorldMatrix(true, false);
      return this.muzzle.getWorldPosition(out);
    }
    return out.set(this.pos.x, this.pos.y + this.height * 0.6, this.pos.z);
  };

  /** 获取 Boss 胸口反应核心（或普通敌人胸腔中心）的世界坐标 */
  enemy.getCoreWorldPos = function getCoreWorldPos(out = new THREE.Vector3()) {
    if (this.isBoss && this.rig && this.rig.core) {
      this.rig.core.updateWorldMatrix(true, false);
      return this.rig.core.getWorldPosition(out);
    }
    return out.set(this.pos.x, this.pos.y + this.height * 0.55, this.pos.z);
  };

  /** 敌人程序化关节动画 */
  enemy.animate = function animate(dt, anim = {}) {
    const safeDt = clamp(dt || 0.016, 0.001, 0.1);
    const k = 1 - Math.exp(-12 * safeDt);
    const {
      moving = false,
      speedRatio = moving ? 1 : 0,
      leaping = this.leaping,
      dashing = this.dashing,
      enraged = this.enraged,
      slowed = this.slowTime > 0,
      burning = this.burnTime > 0,
      phase = this.phase,
      hitFlash = this.hitFlash,
      shieldFrac = 0,
      stunned = false,
      charging = false,
      lasering = false,
      time = 0,
    } = anim;

    const decayRate = this.isBoss ? 1.8 : 2.9;
    this.attackAnim = Math.max(0, this.attackAnim - safeDt * decayRate);
    const atkSwing = Math.sin(this.attackAnim * Math.PI);
    const slowMult = slowed ? 0.55 : 1;

    const targetStride = moving ? clamp(speedRatio, 0.25, 1.5) : 0;
    strideAmp += (targetStride - strideAmp) * k;

    const rig = this.rig;

    if (this.type === 'scavenger') {
      if (strideAmp > 0.02) walkPhase += safeDt * (7.2 + 3.2 * speedRatio) * slowMult;
      const wp = walkPhase;
      const sa = strideAmp;
      const lunge = leaping ? 1 : 0;

      rig.pelvis.position.y = 0.82 + Math.abs(Math.sin(wp)) * 0.08 * sa - 0.1 * lunge;
      rig.leftHip.rotation.x = -Math.sin(wp) * 0.7 * sa + 0.35 * lunge;
      rig.leftKnee.rotation.x = Math.max(0, Math.cos(wp)) * 0.65 * sa + 0.25 * lunge;
      rig.rightHip.rotation.x = Math.sin(wp) * 0.7 * sa - 0.25 * lunge;
      rig.rightKnee.rotation.x = Math.max(0, -Math.cos(wp)) * 0.65 * sa + 0.25 * lunge;

      rig.upperBody.rotation.x = 0.24 + 0.28 * lunge + 0.18 * atkSwing + Math.sin(time * 3) * 0.03;
      rig.upperBody.rotation.y = Math.sin(wp) * 0.14 * sa + 0.45 * atkSwing;
      rig.leftArm.rotation.x = Math.sin(wp) * 0.55 * sa - 0.35 * lunge;
      // 右臂平滑高举蓄力再重劈砸下
      let clubSwing = 0;
      if (this.attackAnim > 0.001) {
        const p = 1 - this.attackAnim;
        if (p < 0.38) clubSwing = -1.65 * Math.sin((p / 0.38) * (Math.PI / 2));
        else if (p < 0.72) clubSwing = -1.65 + 2.55 * Math.sin(((p - 0.38) / 0.34) * (Math.PI / 2));
        else clubSwing = 0.9 * Math.cos(((p - 0.72) / 0.28) * (Math.PI / 2));
      }
      rig.rightArm.rotation.x = -Math.sin(wp) * 0.5 * sa - 0.35 * lunge + clubSwing;
    } else if (this.type === 'guard') {
      if (strideAmp > 0.02) walkPhase += safeDt * (6.2 + 2.5 * speedRatio) * slowMult;
      const wp = walkPhase;
      const sa = strideAmp;

      rig.pelvis.position.y = 0.98 + Math.abs(Math.sin(wp)) * 0.05 * sa + Math.sin(time * 2.2) * 0.015;
      rig.leftHip.rotation.x = -Math.sin(wp) * 0.55 * sa;
      rig.leftKnee.rotation.x = Math.max(0, Math.cos(wp)) * 0.5 * sa;
      rig.rightHip.rotation.x = Math.sin(wp) * 0.55 * sa;
      rig.rightKnee.rotation.x = Math.max(0, -Math.cos(wp)) * 0.5 * sa;

      rig.upperBody.rotation.x = 0.06 * sa - 0.08 * atkSwing;
      rig.upperBody.rotation.y = -0.14 + Math.sin(wp) * 0.07 * sa;
      // 左手防爆盾稳固前护
      rig.leftArm.rotation.x = -0.22 - 0.08 * sa + Math.sin(time * 2.6) * 0.03;
      rig.leftArm.rotation.y = -0.25;
      if (rig.hexPane) {
        rig.hexPane.material.opacity = (this.elite ? 0.52 : 0.44) + 0.1 * Math.sin(time * 5);
      }
      // 右手卡宾枪水平瞄准 + 射击后坐力
      rig.rightArm.rotation.x = -0.02 - 0.24 * atkSwing;
      rig.gun.position.z = 0.42 - 0.14 * atkSwing;
    } else if (this.type === 'hound') {
      const rate = (enraged ? 13.5 : 9.8) * (dashing ? 1.45 : 1) * slowMult;
      if (strideAmp > 0.02 || dashing) walkPhase += safeDt * rate;
      const wp = walkPhase;
      const sa = dashing ? 1.25 : strideAmp;

      // 四足狂奔（前腿组与后腿组反相）
      const frontSwing = Math.sin(wp) * 0.85 * sa;
      const backSwing = Math.sin(wp + Math.PI * 0.85) * 0.85 * sa;
      rig.body.position.y = 0.82 + Math.sin(wp) * 0.09 * sa - (dashing ? 0.1 : 0);
      rig.body.rotation.x = Math.cos(wp) * 0.12 * sa + (dashing ? 0.16 : 0) - 0.12 * atkSwing;

      rig.fl.hip.rotation.x = frontSwing;
      rig.fl.lower.rotation.x = Math.max(0, -frontSwing) * 0.7;
      rig.fr.hip.rotation.x = Math.sin(wp + 0.35) * 0.85 * sa;
      rig.fr.lower.rotation.x = Math.max(0, -Math.sin(wp + 0.35)) * 0.7 * sa;

      rig.bl.hip.rotation.x = backSwing;
      rig.bl.lower.rotation.x = -Math.max(0, backSwing) * 0.65;
      rig.br.hip.rotation.x = Math.sin(wp + Math.PI * 0.85 + 0.35) * 0.85 * sa;
      rig.br.lower.rotation.x = -Math.max(0, Math.sin(wp + Math.PI * 0.85 + 0.35)) * 0.65 * sa;

      // 扑咬与下颌张合
      rig.head.rotation.x = -0.12 * sa - 0.25 * atkSwing;
      rig.jaw.rotation.x = 0.12 + 0.55 * atkSwing + (enraged ? 0.16 * (0.5 + 0.5 * Math.sin(time * 12)) : 0);

      // 刀锋尾甩动
      const tailWag = Math.sin(time * (enraged ? 11 : 5.5)) * (0.28 + 0.25 * sa);
      rig.tailBase.rotation.y = tailWag;
      rig.tailMid.rotation.y = tailWag * 0.85;
      rig.tailTip.rotation.x = 0.25 * atkSwing;

      // 狂暴背刺燃亮
      for (let i = 0; i < rig.spines.length; i += 1) {
        const sp = rig.spines[i];
        if (enraged) {
          const pulse = 0.5 + 0.5 * Math.sin(time * 15 - i * 0.8);
          sp.material.color.setHex(0xff6b24);
          sp.material.emissive.setHex(0xff4512);
          sp.material.emissiveIntensity = 2.6 + pulse * 1.4;
          sp.scale.set(1.18, 1.25 + pulse * 0.25, 1.18);
        } else {
          sp.material.color.setHex(0xff4238);
          sp.material.emissive.setHex(0xff4238);
          sp.material.emissiveIntensity = 1.4;
          sp.scale.set(1, 1, 1);
        }
      }
    } else if (this.isBoss) {
      // Boss 重装机甲·零号：沉重反关节步态 + 核心环变速旋转 + 护盾/瘫痪/冲锋/激光状态演出
      if (strideAmp > 0.02 && !stunned) walkPhase += safeDt * (3.8 + 1.8 * speedRatio) * slowMult;
      const wp = walkPhase;
      const sa = stunned ? 0 : strideAmp;
      const pNum = clamp(phase || 1, 1, 3);

      // 矩阵力场护盾可视化
      if (rig.shieldGroup && rig.shieldMat) {
        const sf = clamp(shieldFrac || 0, 0, 1);
        const showShield = sf > 0;
        rig.shieldGroup.visible = showShield;
        if (showShield) {
          rig.shieldGroup.rotation.y += safeDt * 0.65;
          rig.shieldGroup.rotation.x = Math.sin(time * 0.9) * 0.12;
          const shieldScale = 0.98 + 0.028 * Math.sin(time * 4.5);
          rig.shieldGroup.scale.setScalar(shieldScale);
          rig.shieldMat.opacity = 0.1 + 0.24 * sf;
          rig.shieldMat.emissiveIntensity = 0.75 + 1.5 * sf + 0.25 * Math.sin(time * 8);
          if (rig.shieldWireMat) {
            rig.shieldWireMat.opacity = 0.22 + 0.48 * sf;
          }
        }
      }

      // 反关节双腿沉重迈步
      const lStep = Math.sin(wp) * 0.44 * sa;
      const rStep = Math.sin(wp + Math.PI) * 0.44 * sa;
      rig.leftLeg.hip.rotation.x = -lStep;
      rig.leftLeg.knee.rotation.x = -Math.max(0, Math.cos(wp)) * 0.32 * sa;
      rig.rightLeg.hip.rotation.x = -rStep;
      rig.rightLeg.knee.rotation.x = -Math.max(0, -Math.cos(wp)) * 0.32 * sa;

      // 默认姿态参数
      let pelvisY = 2.35 + Math.abs(Math.sin(wp)) * 0.16 * sa + Math.sin(time * 2.0) * 0.05;
      let pelvisZ = Math.sin(wp) * 0.055 * sa;
      let upperX = 0.06 * sa + 0.16 * atkSwing;
      let upperY = Math.sin(wp) * 0.09 * sa - 0.16 * atkSwing;
      let headX = 0;
      let headY = 0;
      let headZ = 0;
      let rArmX = -0.05 - 0.28 * atkSwing + Math.sin(time * 2.2) * 0.04;
      let rArmZ = 0;
      let lArmX = Math.sin(wp) * 0.25 * sa - 0.95 * atkSwing;
      let lArmZ = 0;
      let spinMult = pNum === 3 ? 3.2 : pNum === 2 ? 1.9 : 1.0;
      const overcharge = 0.5 + 0.5 * Math.sin(time * (4 + pNum * 3.5));
      let coreColorHex = 0xff6b7a;
      let coreEmissiveHex = 0xff6b7a;
      let coreEmissiveInt = 2.4 + (pNum - 1) * 1.1 + overcharge * 0.9;
      let coreLightHex = 0xff3b5c;
      let coreLightInt = 24 + (pNum - 1) * 12 + overcharge * 8;
      let flameY = 0.75 + (pNum - 1) * 0.45 + 0.22 * Math.sin(time * 32);
      let flameXZ = 1;

      if (stunned) {
        // 破盾/撞柱瘫痪：俯身萎顿、双臂垂落、头部剧烈晃动、胸口核心琥珀闪烁
        pelvisY -= 0.45;
        pelvisZ = Math.sin(time * 8) * 0.03;
        upperX = 0.35;
        upperY = Math.sin(time * 10) * 0.06;
        headX = 0.26 + Math.sin(time * 22) * 0.08;
        headY = Math.sin(time * 28) * 0.24;
        headZ = Math.cos(time * 24) * 0.18;
        lArmX = 0.34;
        lArmZ = 0.16;
        rArmX = 0.36;
        rArmZ = -0.16;
        spinMult = 0.25;
        const flicker = 0.35 + 0.65 * Math.abs(Math.sin(time * 26));
        coreColorHex = 0xffaa2b;
        coreEmissiveHex = 0xff8c1a;
        coreEmissiveInt = 1.2 + flicker * 2.2;
        coreLightHex = 0xff9b26;
        coreLightInt = 14 + flicker * 18;
        flameY = 0.35;
      } else if (lasering) {
        // 激光扫射：双臂大张、核心爆燃白红、双约束环极速狂转
        upperX = -0.08;
        lArmX = -0.25;
        lArmZ = 0.85;
        rArmX = -0.25;
        rArmZ = -0.85;
        spinMult = 8.5;
        coreColorHex = 0xffe8ec;
        coreEmissiveHex = 0xff3858;
        coreEmissiveInt = 5.5;
        coreLightHex = 0xff6b82;
        coreLightInt = 52;
        flameY = 1.6 + 0.25 * Math.sin(time * 40);
      } else if (charging) {
        // 冲锋突袭：机身凶猛前倾、推进器尾焰暴涨
        upperX = 0.28;
        lArmX = -0.65;
        lArmZ = 0.18;
        rArmX = 0.22;
        rArmZ = -0.14;
        flameY = 3.2 + 0.32 * Math.sin(time * 48);
        flameXZ = 1.32;
      }

      rig.pelvis.position.y = pelvisY;
      rig.pelvis.rotation.z = pelvisZ;
      rig.upperBody.rotation.x = upperX;
      rig.upperBody.rotation.y = upperY;
      rig.head.rotation.set(headX, headY, headZ);
      rig.rightArm.rotation.set(rArmX, 0, rArmZ);
      rig.cannon.position.z = 0.42 - 0.28 * atkSwing;
      rig.leftArm.rotation.set(lArmX, 0, lArmZ);

      // 反应核心与双约束环旋转
      rig.coreRing1.rotation.z += safeDt * 1.8 * spinMult;
      rig.coreRing2.rotation.z -= safeDt * 1.2 * spinMult;
      rig.coreRing2.rotation.x = 0.25 + Math.sin(time * 2.2 * spinMult) * 0.2;
      rig.core.material.color.setHex(coreColorHex);
      rig.core.material.emissive.setHex(coreEmissiveHex);
      rig.core.material.emissiveIntensity = coreEmissiveInt;
      rig.coreLight.color.setHex(coreLightHex);
      rig.coreLight.intensity = coreLightInt;

      // 背挂导弹荚随阶段展开并点亮弹头
      const podTargetAngle = pNum === 3 ? 0.58 : pNum === 2 ? 0.32 : 0.0;
      for (let i = 0; i < rig.dorsalPods.length; i += 1) {
        const pod = rig.dorsalPods[i];
        pod.rotation.x += (-podTargetAngle - pod.rotation.x) * k;
        pod.position.y += ((2.78 + (pNum - 1) * 0.24) - pod.position.y) * k;
      }
      for (let i = 0; i < rig.podGlows.length; i += 1) {
        rig.podGlows[i].material.emissiveIntensity = 1.1 + (pNum - 1) * 1.35 + overcharge * 0.7;
      }

      // 喷射器尾焰
      for (let i = 0; i < rig.thrusterFlames.length; i += 1) {
        rig.thrusterFlames[i].scale.set(flameXZ, flameY, flameXZ);
      }
    }

    // 状态着色：受击白闪 / 灼烧火光 / 冰霜减速蓝辉
    applyStatusTint(built.tintRecords, hitFlash, slowed, burning, time);
  };

  bar.set(1);
  enemy.animate(0.016, { moving: false, time: 0 });
  return enemy;
}

// ============================================================
// 差异化 Low-Poly 弹幕（局部 +Z 为飞行正方向）
// ============================================================
export function createProjectileMesh(scene, color, radius, ultimate = false, weaponId = null) {
  const group = new THREE.Group();

  if (ultimate) {
    // 龙息弹：多层灼热火球核心 + 外层锯齿烈焰 + 尾焰锥 + 暖橙点光源
    const inner = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * 0.85, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff3c4 }),
    );
    group.add(inner);

    const shell = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius * 1.32, 0),
      new THREE.MeshBasicMaterial({
        color: 0xff6a1a,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    group.add(shell);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.55, radius * 0.14, 5, 10),
      new THREE.MeshBasicMaterial({
        color: 0xffc864,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );
    group.add(halo);

    const tail = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 1.05, radius * 2.8, 6),
      new THREE.MeshBasicMaterial({
        color: 0xff4c1a,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    tail.rotation.x = -Math.PI / 2;
    tail.position.z = -radius * 1.5;
    group.add(tail);

    const light = new THREE.PointLight(0xff7a2f, 22, 16, 2);
    group.add(light);
  } else if (weaponId === 'pulse') {
    // 脉冲步枪：修长发光青色等离子弹矢
    const bolt = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.34, radius * 0.56, radius * 4.2, 6),
      new THREE.MeshBasicMaterial({ color: 0xe6fbff }),
    );
    bolt.rotation.x = Math.PI / 2;
    group.add(bolt);

    const aura = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.65, radius * 0.85, radius * 4.6, 6),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    aura.rotation.x = Math.PI / 2;
    group.add(aura);
  } else if (weaponId === 'rail') {
    // 磁轨炮：高速紫电穿甲长矛 + 能量加速环
    const spear = new THREE.Mesh(
      new THREE.ConeGeometry(radius * 0.58, radius * 5.8, 6),
      new THREE.MeshBasicMaterial({ color: 0xf7e6ff }),
    );
    spear.rotation.x = Math.PI / 2;
    spear.position.z = radius * 0.8;
    group.add(spear);

    const trail = new THREE.Mesh(
      new THREE.CylinderGeometry(radius * 0.36, radius * 0.14, radius * 4.5, 6),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    trail.rotation.x = Math.PI / 2;
    trail.position.z = -radius * 1.4;
    group.add(trail);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.95, radius * 0.14, 5, 6),
      new THREE.MeshBasicMaterial({ color }),
    );
    group.add(ring);
  } else if (weaponId === 'shotgun') {
    // 等离子霰弹：炽热琥珀菱形爆裂弹丸
    const spark = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 1.15, 0),
      new THREE.MeshBasicMaterial({ color: 0xffe4b5 }),
    );
    spark.scale.set(0.9, 0.9, 1.75);
    group.add(spark);

    const shell = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 1.45, 0),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      }),
    );
    shell.scale.set(1.0, 1.0, 1.85);
    group.add(shell);
  } else if (weaponId === 'tracker') {
    // 追踪手枪：翡翠绿棱面导向飞镖
    const dart = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 1.05, 0),
      new THREE.MeshBasicMaterial({ color }),
    );
    dart.scale.set(0.85, 0.45, 2.3);
    group.add(dart);

    const fin = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 0.9, 0),
      new THREE.MeshBasicMaterial({ color: 0xe6fff2 }),
    );
    fin.scale.set(0.35, 0.9, 1.6);
    group.add(fin);

    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 0.85, radius * 0.11, 4, 6),
      new THREE.MeshBasicMaterial({ color: 0x9bffcb, transparent: true, opacity: 0.75 }),
    );
    collar.position.z = -radius * 0.7;
    group.add(collar);
  } else if (weaponId === 'frost') {
    // 冰霜发射器：六边形多面冰晶簇
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 0.95, 0),
      new THREE.MeshBasicMaterial({ color: 0xe8fbff }),
    );
    group.add(crystal);

    for (let i = 0; i < 3; i += 1) {
      const shard = new THREE.Mesh(
        new THREE.ConeGeometry(radius * 0.42, radius * 1.9, 4),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      shard.rotation.z = (i / 3) * Math.PI;
      shard.rotation.x = Math.PI / 2;
      group.add(shard);
    }
  } else {
    // 敌方能量球：炽热多面核心 + 倾斜约束光环
    const core = new THREE.Mesh(
      new THREE.DodecahedronGeometry(radius * 0.95, 0),
      new THREE.MeshBasicMaterial({ color }),
    );
    group.add(core);

    const hot = new THREE.Mesh(
      new THREE.OctahedronGeometry(radius * 0.58, 0),
      new THREE.MeshBasicMaterial({ color: 0xfff0f2 }),
    );
    group.add(hot);

    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(radius * 1.35, radius * 0.15, 5, 8),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI / 3;
    group.add(ring);
  }

  scene.add(group);
  return group;
}

// ============================================================
// Low-Poly 掉落物模型（晶体簇 / 武器核心 / Boss 核心 / 全息蓝图）
// ============================================================
export function createPickupMesh(scene, type) {
  const group = new THREE.Group();
  let haloColor = 0x58e6ff;

  if (type === 'crystal') {
    // 发光 Low-Poly 纳米晶体簇
    const crystalMat = glowMat(0x58e6ff, 1.8, { roughness: 0.18, metalness: 0.35 });
    const innerMat = glowMat(0xc4f8ff, 2.2);
    const cluster = new THREE.Group();
    cluster.position.y = 1.02;
    addMesh(cluster, new THREE.CylinderGeometry(0.06, 0.22, 0.78, 6), crystalMat, [0, 0.06, 0]);
    addMesh(cluster, new THREE.ConeGeometry(0.14, 0.52, 5), innerMat, [0.18, -0.06, 0.08], [0.22, 0, -0.45]);
    addMesh(cluster, new THREE.ConeGeometry(0.12, 0.44, 5), crystalMat, [-0.16, -0.08, -0.06], [-0.2, 0, 0.42]);
    group.add(cluster);
    haloColor = 0x58e6ff;
  } else if (type === 'core') {
    // 悬浮旋转全息武器核心：紫色二十面体 + 双陀螺环
    const coreGroup = new THREE.Group();
    coreGroup.position.y = 1.1;
    addMesh(coreGroup, new THREE.IcosahedronGeometry(0.36, 0), glowMat(0xd19eff, 2.0));
    addMesh(coreGroup, new THREE.TorusGeometry(0.56, 0.045, 5, 8), glowMat(0x9a5cff, 1.8), [0, 0, 0], [Math.PI / 3, 0.2, 0]);
    addMesh(coreGroup, new THREE.TorusGeometry(0.48, 0.035, 5, 8), metalMat(0xe8e0ff), [0, 0, 0], [-Math.PI / 4, Math.PI / 3, 0]);
    group.add(coreGroup);
    haloColor = 0xc89cff;
  } else if (type === 'boss') {
    // 炽红首领反应核心球 + 双倾斜约束环
    const orbGroup = new THREE.Group();
    orbGroup.position.y = 1.18;
    addMesh(orbGroup, new THREE.IcosahedronGeometry(0.46, 0), glowMat(0xff425c, 2.4));
    addMesh(orbGroup, new THREE.TorusGeometry(0.76, 0.06, 5, 10), glowMat(0xff8c9c, 2.0), [0, 0, 0], [Math.PI / 3, 0, 0]);
    addMesh(orbGroup, new THREE.TorusGeometry(0.66, 0.045, 5, 10), flatMat(0xffffff), [0, 0, 0], [-Math.PI / 3, 0.4, 0]);
    group.add(orbGroup);
    haloColor = 0xff5c77;
  } else {
    // 金色全息外骨骼蓝图数据卡
    const cardGroup = new THREE.Group();
    cardGroup.position.y = 1.05;
    cardGroup.rotation.set(0.32, Math.PI / 4, 0.14);
    addBox(cardGroup, 0.86, 0.1, 0.64, 0, 0, 0, glowMat(0xffca4d, 1.5, { metalness: 0.45 }));
    addBox(cardGroup, 0.92, 0.06, 0.7, 0, -0.02, 0, metalMat(0x283648));
    addBox(cardGroup, 0.56, 0.04, 0.36, 0, 0.07, 0, glowMat(0x7fe9ff, 1.8));
    group.add(cardGroup);
    haloColor = 0xffd166;
  }

  // 清晰地面信标双光环
  const halo = new THREE.Mesh(
    new THREE.RingGeometry(type === 'blueprint' ? 0.62 : 0.48, type === 'blueprint' ? 0.8 : 0.66, 24),
    new THREE.MeshBasicMaterial({
      color: haloColor,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.08;
  halo.userData.noShadow = true;
  group.add(halo);

  scene.add(group);
  return group;
}

// ============================================================
// Low-Poly 死亡碎裂方块/多面体粒子生成器
// ============================================================
export function createShatterPieces(scene, pos, color, scale = 1, count = 10) {
  const pieces = [];
  const baseColor = new THREE.Color(color);
  const darkTint = baseColor.clone().multiplyScalar(0.55);
  const brightTint = baseColor.clone().lerp(new THREE.Color(0xffffff), 0.35);

  for (let i = 0; i < count; i += 1) {
    const pick = i % 3;
    const sz = (0.14 + Math.random() * 0.2) * Math.max(0.7, Math.sqrt(scale));
    let geo;
    if (pick === 0) geo = new THREE.TetrahedronGeometry(sz * 1.15, 0);
    else if (pick === 1) geo = new THREE.BoxGeometry(sz * 1.4, sz * 0.65, sz * 1.1);
    else geo = new THREE.OctahedronGeometry(sz, 0);

    const shardColor = i % 4 === 0 ? brightTint : i % 3 === 0 ? darkTint : baseColor;
    const isEmissive = i % 4 === 0;
    const mat = new THREE.MeshStandardMaterial({
      color: shardColor,
      emissive: isEmissive ? shardColor : new THREE.Color(0x000000),
      emissiveIntensity: isEmissive ? 1.1 : 0,
      flatShading: true,
      roughness: 0.44,
      metalness: 0.36,
      transparent: true,
      opacity: 1,
    });

    const mesh = new THREE.Mesh(geo, mat);
    const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
    const spreadR = (0.2 + Math.random() * 0.55) * scale;
    mesh.position.set(
      pos.x + Math.cos(angle) * spreadR,
      Math.max(0.35, (pos.y || 0) + (0.45 + Math.random() * 1.15) * scale),
      pos.z + Math.sin(angle) * spreadR,
    );
    mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    mesh.castShadow = true;
    scene.add(mesh);

    const speedOut = (2.8 + Math.random() * 5.2) * Math.sqrt(Math.max(0.6, scale));
    const speedUp = (4.2 + Math.random() * 5.8) * Math.sqrt(Math.max(0.6, scale));
    const vel = new THREE.Vector3(
      Math.cos(angle) * speedOut,
      speedUp,
      Math.sin(angle) * speedOut,
    );
    const rotVel = new THREE.Vector3(
      (Math.random() - 0.5) * 16,
      (Math.random() - 0.5) * 16,
      (Math.random() - 0.5) * 16,
    );

    pieces.push({ mesh, vel, rotVel, mat });
  }

  return pieces;
}
