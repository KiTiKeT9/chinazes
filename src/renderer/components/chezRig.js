import { expressionFor } from './chezExpression.js';
import * as T from 'three';

// Bind the GLB's separate garment and limb meshes to a common joint chain.
// Coordinates are metres, measured in the rest pose of chez-model.mjs.
function limb(model, side, arm) {
  const name = side > 0 ? 'Left' : 'Right';
  const base = model.getObjectByName(name + (arm ? 'Sleeve' : 'Leg'));
  const end = model.getObjectByName(name + (arm ? 'Hand' : 'Shoe'));
  const upper = new T.Bone(),
    lower = new T.Bone(),
    tip = new T.Bone();
  upper.position.set(side * (arm ? 0.148 : 0.09), arm ? 1.399 : 0.947, 0);
  lower.position.set(side * (arm ? 0.059 : -0.012), arm ? -0.201 : -0.313, 0);
  tip.position.set(side * (arm ? 0.043 : 0.018), arm ? -0.287 : -0.425, 0);
  model.add(upper);
  upper.add(lower);
  lower.add(tip);
  model.updateMatrixWorld(true);
  tip.attach(end);
  const skeleton = new T.Skeleton([upper, lower]);
  const jointY = upper.position.y + lower.position.y - base.position.y;
  for (const mesh of base.children.slice()) {
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const joints = [],
      weights = [];
    for (let i = 0; i < pos.count; i++) {
      const t = T.MathUtils.smoothstep(pos.getY(i), jointY - 0.075, jointY + 0.075);
      joints.push(0, 1, 0, 0);
      weights.push(t, 1 - t, 0, 0);
    }
    geo.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
    geo.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
    const skin = new T.SkinnedMesh(geo, mesh.material);
    skin.frustumCulled = false;
    base.remove(mesh);
    base.add(skin);
    skin.bind(skeleton, mesh.matrixWorld);
  }
  return { upper, lower, tip, skeleton };
}

export function rig(model) {
  const head = model.getObjectByName('Head');
  const sides = [-1, 1].map((side) => ({
    side,
    arm: limb(model, side, true),
    leg: limb(model, side, false),
    strap: model.getObjectByName((side > 0 ? 'Left' : 'Right') + 'Strap'),
  }));
  const face = expressionFor(head);
  const torso = new T.Group();
  torso.position.y = 0.995;
  model.add(torso);
  for (const child of ['Head', 'Neck', 'Jacket']) torso.attach(model.getObjectByName(child));
  for (const { arm, strap } of sides) {
    torso.attach(arm.upper);
    torso.attach(strap);
  }
  let stride = 0,
    amplitude = 0,
    facing = 0,
    previous = 0;
  const { sin, cos, PI } = Math;
  const { damp, smoothstep } = T.MathUtils;
  const blends = {};
  function animate(t, state, look, spin) {
    const dt = Math.min(0.07, Math.max(0, t - previous));
    previous = t;
    const { pose = {}, reaction, listening, busy, walking } = state;
    const age = reaction ? Math.max(0, t - reaction.start) : 0;
    const blend = (key, value, speed = 11) => (blends[key] = damp(blends[key] || 0, value, speed, dt));
    const envelope = reaction
      ? smoothstep(age, 0, 0.37) * (1 - smoothstep(age, reaction.duration - 0.42, reaction.duration))
      : 0;
    const action = (name) => blend(name, reaction?.name === name ? envelope : 0, 18);
    const sleep = action('sleep'),
      joy = action('joy'),
      support = action('support'),
      curious = action('curious');
    const jaw = face(t, dt, sleep,state.mood||0);
    const wave = action('wave'),
      bow = action('bow'),
      dance = action('dance');
    const held = blend('held', pose.dragging ? 1 : 0);
    const listeningTilt = blend('tilt', listening ? 0.095 : 0, 6);
    const thought = blend('thought', busy ? 0.055 : 0, 5);
    const jump = reaction?.name === 'jump';
    const flight = jump ? Math.max(0, 1 - ((age - 0.49) / 0.19) ** 2) : 0;
    const squat = jump
      ? 0.055 * Math.exp(-(((age - 0.2) / 0.105) ** 2)) + 0.044 * Math.exp(-(((age - 0.73) / 0.095) ** 2))
      : 0;
    const bounce = blend('jump', 0.144 * flight - squat, 32);
    const walk = walking && pose.moving && !pose.dragging && !envelope;
    amplitude = damp(amplitude, walk ? 1 : 0, 9, dt);
    facing = damp(facing, walk ? pose.direction * 0.92 : 0, 6, dt);
    stride += dt * (4.25 + 0.94 * amplitude);
    const swing = cos(stride) * amplitude;
    const sway = sin(age * 5.5);
    const breathe = sin(t * 2.15) + 0.25 * sin(t * 3.4);
    const drop = 0.024 * swing * swing;
    model.rotation.y = spin + facing + 0.032 * sin(t * 1.1) + dance * 0.22 * sway;
    model.position.y = bounce - drop - 0.008 * dance * (1 - cos(age * 11));
    torso.position.y = 0.995 + 0.0025 * breathe;
    torso.rotation.y = 0.048 * swing + 0.17 * dance * sin(age * 5.5 - 0.22);
    torso.rotation.z = 0.017 * sin(stride) * amplitude + 0.083 * dance * sway + held * 0.052 * sin(t * 5);
    torso.rotation.x = 0.25 * bow + 0.03 * amplitude - 0.004 * breathe + 0.9 * squat + 0.085 * sleep;
    head.rotation.y = damp(head.rotation.y, 0.17 * look + (state.mood||0)*.08 - 0.18 * facing - 0.032 * swing, 7, dt);
    head.rotation.z = damp(
      head.rotation.z,
      0.025 * sin(t * 1.6) +
        listeningTilt +
        wave * 0.12 +
        dance * 0.095 * sin(age * 5.5 - 0.38) +
        0.23 * curious - 0.12 * support +
        0.12 * sleep,
      11,
      dt
    );
    head.rotation.x = damp(
      head.rotation.x,
      0.064 * jaw +
        thought * sin(t * 2.3) +
        0.014 * cos(t * 2) +
        0.18 * bow + support * (0.08 - 0.045 * cos(age * 5)) +
        0.29 * sleep -
        0.08 * joy -
        0.019 * amplitude * cos(2 * stride - 0.25),
      12,
      dt
    );
    for (const { side, arm, leg, strap } of sides) {
      // Solve both joints from the ankle target. The supporting foot moves back
      // at walking speed, the other foot rises and swings past it.
      const phase = (stride + (side === 1 ? 0 : PI)) % (2 * PI);
      const swingPhase = phase > PI;
      const progress = swingPhase ? (phase - PI) / PI : phase / PI;
      const reach = 0.173 * amplitude * (swingPhase ? -cos(progress * PI) : 1 - 2 * progress);
      const lift = swingPhase ? 0.065 * amplitude * sin(progress * PI) ** 2 : 0;
      const y =
        0.736 - drop - lift + Math.min(0, bounce) - 0.008 * dance * (1 - cos(age * 11)) - 0.04 * flight;
      const a = 0.313,
        b = 0.425;
      const knee = Math.acos(T.MathUtils.clamp((reach * reach + y * y - a * a - b * b) / (2 * a * b), -1, 1));
      const hip = -Math.atan2(reach, y) - Math.atan2(b * sin(knee), a + b * cos(knee));
      leg.upper.rotation.x = hip;
      leg.lower.rotation.x = knee;
      leg.tip.rotation.x = -hip - knee + lift * 1.3 + 0.18 * flight;
      const greeting = side === -1 ? wave : 0;
      const beat = sin(age * 9.2);
      arm.upper.rotation.x =
        0.215 * side * cos(stride - 0.13) * amplitude - 0.29 * bow - 0.35 * flight - 0.025 * breathe;
      arm.lower.rotation.x = -0.088 * amplitude - 0.075 - 0.035 * sin(t * 2.1) - 0.18 * greeting;
      arm.upper.rotation.z =
        side *
        (0.015 +
          0.98 * greeting +
          0.45 * flight +
          0.25 * held +
          joy * 1.26 +
          dance * (0.7 + 0.3 * sway * side));
      arm.lower.rotation.z =
        side * (greeting * (1.56 + 0.31 * beat) + 0.26 * flight + 0.4 * dance + joy * 0.91);
      arm.tip.rotation.z =
        side * (0.24 * greeting * sin(age * 9.2 - 0.53) + 0.16 * dance * sin(age * 5.5 - 0.45));
      strap.rotation.x = damp(strap.rotation.x, side * swing * 0.23 + 0.18 * flight - 0.21 * bow, 9, dt);
    }
  }
  return {
    animate,
    dispose: () =>
      sides.forEach(({ arm, leg }) => {
        arm.skeleton.dispose();
        leg.skeleton.dispose();
      }),
  };
}
