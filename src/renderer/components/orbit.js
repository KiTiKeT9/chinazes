import * as T from 'three';
import { createBlink, voiceShape } from './chezFace.mjs';

function piece(parent, geometry, color, x, y, z, lit = false) {
  const material = lit
    ? new T.MeshBasicMaterial({ color })
    : new T.MeshStandardMaterial({ color, roughness: 0.43, metalness: 0.13 });
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function oval(parent, color, x, y, z, a, b, c, lit) {
  const mesh = piece(parent, new T.SphereGeometry(1, 36, 24), color, x, y, z, lit);
  mesh.scale.set(a, b, c);
  return mesh;
}
function ring(parent, color, y, radius, tube) {
  const band = piece(parent, new T.TorusGeometry(radius, tube, 12, 50), color, 0, y, 0);
  band.rotation.x = Math.PI / 2;
  return band;
}
const coral = 0xff816c,
  ink = 0x201e30,
  white = 0xfff1df;
export function dress(model, head, config, bot = false) {
  const scale = bot ? 2.85 : 1;
  const group = new T.Group();
  group.scale.setScalar(scale);
  head.add(group);
  if (!bot) {
    const tint = { night: 0x929adb, mint: 0x92ffdf }[config.outfit];
    if (tint)
      model.traverse((node) => {
        if (/Jacket|Sleeve|Shoe/.test(node.material?.name)) node.material.color.setHex(tint);
      });
  }
  if (config.outfit !== 'classic') {
    const scarf = new T.Group();
    scarf.position.y = bot ? -0.36 : -0.02;
    scarf.scale.setScalar(bot ? 2.15 : 1);
    head.add(scarf);
    const color = config.outfit === 'night' ? 0x483c91 : 0x158e87;
    ring(scarf, color, 0, 0.12, 0.036).scale.y = 0.89;
    ring(scarf, color, 0.025, 0.114, 0.032);
    oval(scarf, color, -0.068, -0.004, 0.102, 0.044, 0.04, 0.04);
    oval(scarf, color, -0.094, -0.082, 0.112, 0.033, 0.1, 0.022).rotation.z = -0.28;
  }
  if (config.accessory === 'ears') {
    for (const s of [-1, 1]) {
      const ear = new T.Group();
      group.add(ear);
      ear.position.set(s * (bot ? 0.112 : 0.09), bot ? 0.12 : 0.249, bot ? 0.024 : 0.017);
      ear.rotation.z = -s * 0.32;
      piece(ear, new T.ConeGeometry(0.055, 0.105, 4), 0x593342, 0, 0, 0).rotation.y = 0.785;
      piece(ear, new T.ConeGeometry(0.035, 0.072, 4), coral, 0, -0.005, 0.022).rotation.y = 0.785;
    }
  }
  if (config.accessory === 'halo') {
    const halo = ring(group, 0xffca63, bot ? 0.17 : 0.296, 0.114, 0.009);
    halo.rotation.y = 0.18;
    halo.material.emissive.setHex(0xe67b25);
  }
}

// A second, self-contained 3D rig with a floating body, articulated fins and a luminous face.
export function orbit() {
  const model = new T.Group(),
    head = new T.Group();
  head.position.y = 1.18;
  model.add(head);
  const shell = oval(head, white, 0, 0, 0, 0.48, 0.39, 0.37);
  oval(head, ink, 0, 0, 0.166, 0.425, 0.319, 0.26);
  const eyes = [],
    arms = [];
  for (const s of [-1, 1]) {
    const eye = oval(head, 0x7bfff5, s * 0.151, 0.025, 0.411, 0.036, 0.082, 0.021, true);
    eye.rotation.y = s * 0.24;
    eyes.push(eye);
    for (let i = 0; i < 3; i++)
      oval(
        head,
        coral,
        s * (0.163 + i * 0.029),
        -0.091,
        0.389 - i * 0.011,
        0.008,
        0.016,
        0.009,
        true,
      ).rotation.z = -0.45;
    oval(head, ink, s * 0.451, -0.008, -0.01, 0.067, 0.152, 0.15);
    oval(head, coral, s * 0.482, -0.008, -0.01, 0.049, 0.112, 0.109);
    const arm = new T.Group();
    arm.position.set(s * 0.237, 0.719, 0);
    model.add(arm);
    oval(arm, white, 0, -0.145, 0, 0.086, 0.189, 0.1);
    oval(arm, coral, 0, -0.259, 0.03, 0.068, 0.072, 0.068);
    arms.push(arm);
  }
  const mouth = oval(head, 0xff9d96, 0, -0.083, 0.418, 0.056, 0.012, 0.014, true);
  const hull = oval(model, white, 0, 0.59, 0, 0.281, 0.32, 0.235);
  ring(model, ink, 0.395, 0.187, 0.036).scale.y = 0.85;
  ring(model, coral, 0.344, 0.15, 0.022).scale.y = 0.85;
  oval(model, ink, 0, 0.602, 0.212, 0.112, 0.109, 0.042);
  oval(model, coral, 0, 0.602, 0.235, 0.08, 0.08, 0.038, true);
  const jet = oval(model, 0x74faf2, 0, 0.254, 0, 0.075, 0.115, 0.076, true);
  const blink = createBlink();
  let previous = 0;
  return {
    model,
    head,
    shell,
    hull,
    animate(t, state, look, spin) {
      const dt = Math.min(0.07, t - previous);
      previous = t;
      const { reaction: r, pose = {}, busy, listening } = state;
      const a = r ? t - r.start : 0;
      const f = r
        ? T.MathUtils.smoothstep(a, 0, 0.3) * (1 - T.MathUtils.smoothstep(a, r.duration - 0.35, r.duration))
        : 0;
      const act = (name) => (r?.name === name ? f : 0);
      const asleep = act('sleep'),
        wave = act('wave'),
        dance = act('dance'),
        joy = act('joy') + act('jump');
      const walk = pose.moving ? pose.direction : 0;
      const damp = (v, target) => T.MathUtils.damp(v, target, 9, dt);
      const beat = Math.sin(a * 6);
      model.rotation.y = damp(model.rotation.y, spin + 0.55 * walk + 0.2 * dance * beat);
      model.rotation.z = damp(model.rotation.z, -0.08 * walk + dance * 0.17 * beat);
      model.position.y =
        0.042 * Math.sin(t * 2.6) - asleep * 0.137 + joy * 0.155 + dance * 0.065 * Math.cos(a * 12);
      head.rotation.y = damp(head.rotation.y, look * 0.35);
      head.rotation.z = damp(
        head.rotation.z,
        (listening ? 0.14 : 0) + act('curious') * 0.31 - act('support') * 0.16 + (busy ? 0.08 * Math.sin(t * 3) : 0),
      );
      head.rotation.x = 0.3 * (act('bow') + asleep);
      const lid = Math.max(blink(t), asleep);
      for (const eye of eyes) eye.scale.y = 0.082 - 0.074 * lid;
      mouth.scale.y = 0.012 + 0.056 * voiceShape()[0] + joy * 0.018;
      arms.forEach((arm, i) => {
        arm.rotation.z =
          (i ? 1 : -1) *
          (0.36 +
            0.075 * Math.sin(t * 2) +
            dance * (1 + beat * 0.45) +
            joy * 1.4 +
            (!i ? wave * (1.95 + 0.28 * Math.sin(a * 9)) : 0));
      });
      jet.scale.y = 0.11 + 0.015 * Math.sin(t * 16) + 0.03 * Math.abs(walk);
    },
    dispose() {},
  };
}
