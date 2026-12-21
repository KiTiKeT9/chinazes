import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { readFileSync, writeFileSync } from 'node:fs';

import { PNG } from 'pngjs';
import { buildHead } from './chez-head.mjs';

// Elliptical sections in the coordinate system of the two orthographic designs.
// Each row has height from crown, left and right contour, depth radius, depth offset.
const root = new T.Group();

// Profile landmarks give front/back bounds on the side texture at each height.
const outlines = {
  Jacket: [
    [271, 402, 480],
    [283, 424, 521],
    [296, 425, 540],
    [320, 422, 533],
    [345, 416, 531],
    [365, 411, 537],
    [388, 413, 529],
  ],
  Sleeve: [
    [338, 452, 469],
    [362, 438, 493],
    [407, 422, 522],
    [455, 414, 535],
    [485, 412, 540],
    [550, 411, 541],
    [586, 420, 532],
    [675, 421, 540],
    [748, 412, 523],
    [784, 417, 514],
    [812, 429, 490],
    [860, 427, 476],
  ],
  Hand: [
    [856, 433, 473],
    [877, 424, 473],
    [913, 420, 473],
    [952, 427, 462],
    [984, 437, 451],
    [988, 441, 446],
  ],
  Shoe: [
    [1546, 420, 431],
    [1559, 413, 432],
    [1590, 400, 476],
    [1614, 383, 505],
    [1660, 361, 512],
    [1682, 337, 515],
    [1705, 294, 521],
    [1722, 281, 526],
    [1750, 289, 522],
    [1763, 319, 498],
    [1766, 388, 409],
  ],
};
function profileBounds(rows, y) {
  const idx = rows.findIndex(([height]) => height >= y);
  if (idx <= 0) return (idx < 0 ? rows.at(-1) : rows[0]).slice(1);
  const a = rows[idx - 1],
    b = rows[idx];
  return [1, 2].map((n) => T.MathUtils.lerp(a[n], b[n], (y - a[0]) / (b[0] - a[0])));
}
// Bake a continuous cylindrical UV chart per part. The duplicate at +/-pi samples
// the same texel, including a wrapped border for mipmapped views.
const source = ['front', 'back', 'profile', 'right'].map((name) =>
  PNG.sync.read(readFileSync('docs/chez-' + name + '.png')),
);
const baked = new Map();
const { PI, sin, cos, abs, max, min } = Math;
const { lerp, smoothstep } = T.MathUtils;

function sample(index, x, y) {
  const { data, width } = source[index];
  const ix = Math.floor(x),
    iy = Math.floor(y);
  const c = [0, 0, 0, 0];
  for (let dy = 0; dy <= 1; dy++)
    for (let dx = 0; dx <= 1; dx++) {
      const p = ((iy + dy) * width + ix + dx) * 4;
      const w = ((1 - abs(x - ix - dx)) * (1 - abs(y - iy - dy)) * data[p + 3]) / 255;
      for (let i = 0; i < 3; i++) c[i] += w * data[p + i];
      c[3] += w;
    }
  return c;
}

function bake(name, rows, mirror, kind) {
  const profile = outlines[kind];
  const first = rows[0][0],
    span = rows.at(-1)[0] - first;
  const w = Math.ceil(max(...rows.map((r) => max(r[2] - r[1], r[3] * 2))) * PI);
  const h = span;
  const border = 12;
  const chart = new PNG({ width: w + 2 * border, height: h + 2 * border });
  for (let j = 0; j <= h; j++) {
    const y = first + (span * j) / h;
    const [l, r] = profileBounds(rows, y);
    const mid = (l + r) / 2;
    const cut = kind === 'Jacket' ? 0.94 : kind === 'Shoe' ? 0.64 : 0.74;
    const fade = 0.24;
    const bounds = profile && profileBounds(profile, y);
    for (let i = 0; i < w; i++) {
      const angle = (i / w - 0.5) * 2 * PI;
      const s = sin(angle),
        f = cos(angle),
        a = abs(angle);
      const rear = f < 0;
      const radius = (r - l) / 2;
      let tx = mid + radius * s - min(6, radius * 0.24) * s ** 7;
      if (kind === 'Leg') tx = mid + radius * s * 0.73;
      if (rear !== mirror) tx = 887 - tx;
      const front = sample(rear ? 1 : 0, tx, y);
      let alt, mix;
      if (bounds) {
        const [low, high] = bounds;
        const u = lerp(low + 3, high - 3, (cos(cut) - f) / (cos(cut) + cos(cut)));
        alt = sample(2, max(low + 1, min(high - 1, u)), y);
        mix = smoothstep(a, cut - fade, cut + fade) * (1 - smoothstep(a, PI - cut - fade, PI - cut + fade));
        if (kind === 'Jacket') mix *= 1 - smoothstep(y, 346, 390);
      } else {
        const otherX = 887 - tx;
        alt = sample(rear ? 0 : 1, otherX, y);
        mix = 0.5 * (1 - smoothstep(abs(f), 0, 0.29));
      }
      const total = front[3] * (1 - mix) + alt[3] * mix;
      const offset = ((j + border) * chart.width + i + border) * 4;
      for (let k = 0; k < 3; k++) {
        chart.data[offset + k] = Math.round(
          total > 0.08
            ? (front[k] * (1 - mix) + alt[k] * mix) / total
            : chart.data[offset - chart.width * 4 + k] || 62,
        );
      }
      if (kind === 'Jacket' && y < 298) {
        const collar = smoothstep(abs(radius * s), 34, 49);
        const trim = [43, 32, 37];
        const hood = [127, 50, 49];
        for (let k = 0; k < 3; k++) {
          const base = lerp(trim[k], hood[k], collar);
          chart.data[offset + k] = lerp(base, chart.data[offset + k], smoothstep(y, 278, 298));
        }
      }
      chart.data[offset + 3] = 255;
    }
    const row = (j + border) * chart.width * 4;
    chart.data.copyWithin(row, row + w * 4, row + (w + border) * 4);
    chart.data.copyWithin(row + (w + border) * 4, row + border * 4, row + border * 8);
  }
  const pitch = chart.width * 4;
  for (let i = 0; i < border; i++) {
    chart.data.copyWithin(i * pitch, border * pitch, (border + 1) * pitch);
    chart.data.copyWithin((border + h + i) * pitch, (border + h) * pitch, (border + h + 1) * pitch);
  }
  baked.set(name, PNG.sync.write(chart));
  return (t, y) => [
    (border + 0.5 + t * w) / chart.width,
    (border + 0.5 + (h * (y - first)) / span) / chart.height,
  ];
}

function loft(name, sections, mirror = false) {
  const group = new T.Group();
  group.name = name;
  const kind = name.replace(/^(Left|Right)/, '');
  const pivot = sections[0][0];
  group.position.y = (1770 - pivot) / 1000;
  root.add(group);
  const chart = bake(name, sections, mirror, kind);
  const mat = new T.MeshBasicMaterial({ name, side: T.DoubleSide });
  const points = [],
    uv = [],
    idx = [];
  const N = 96;
  function ring([y, l, r, d, z = 0]) {
    const base = points.length / 3;
    const mid = (l + r) / 2;
    for (let j = 0; j <= N; j++) {
      const a = 2 * PI * (j / N - 0.5);
      const f = cos(a);
      const x = mid + ((r - l) * sin(a)) / 2;
      const u = mirror ? 887 - x : x;
      const depth = z + d * f;
      // The collar dips toward the front of the neck.
      const dip = kind === 'Jacket' ? (1 - smoothstep(y, 271, 354)) * (11 + 12 * f) : 0;
      points.push((u - 443.5) / 1000, (pivot - y - dip) / 1000, depth / 1000);
      uv.push(...chart(j / N, y));
      if (base && j) {
        const k = base + j;
        if (mirror) idx.push(k - N - 2, k - N - 1, k, k - N - 2, k, k - 1);
        else idx.push(k - N - 2, k, k - N - 1, k - N - 2, k - 1, k);
      }
    }
  }
  ring(sections[0]);
  const spline = new T.CatmullRomCurve3(sections.map(([y, l, r]) => new T.Vector3(y, l, r)));
  const depthCurve = new T.CatmullRomCurve3(sections.map(([y, l, r, d, z = 0]) => new T.Vector3(y, d, z)));
  for (let i = 1; i < sections.length; i++) {
    const count = Math.ceil((sections[i][0] - sections[i - 1][0]) / 7);
    for (let k = 1; k <= count; k++) {
      const t = (i - 1 + k / count) / (sections.length - 1);
      const { x: y, y: l, z: r } = spline.getPoint(t);
      const { y: d, z } = depthCurve.getPoint(t);
      ring([y, l, r, d, z]);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  group.add(new T.Mesh(geo, mat));
}
buildHead(root, baked, sample);
loft('Jacket', [
  [271, 413, 474, 30],
  [275, 365, 522, 75],
  [281, 308, 579, 106, -3],
  [296, 272, 615, 132],
  [323, 292, 595, 119],
  [360, 273, 614, 122],
  [382, 274, 613, 132, 6],
  [404, 275, 612, 143, 12],
  [423, 277, 610, 151, 15],
  [445, 280, 607, 154, 17],
  [467, 281, 606, 151, 16],
  [481, 282, 605, 145, 13],
  [540, 287, 600, 128, 7],
  [581, 278, 609, 121, 3],
  [649, 236, 651, 129],
  [685, 210, 677, 137, -4],
  [728, 217, 670, 146, -7],
  [754, 234, 653, 138, -9],
  [799, 237, 650, 132, -10],
  [805, 249, 638, 0],
]);
loft('Skirt', [
  [648, 301, 586, 99],
  [811, 251, 636, 130],
  [873, 243, 644, 158],
  [878, 243, 644, 0],
]);
for (const m of [false, true]) {
  const id = m ? 'Left' : 'Right';
  const add = (name, rows) => loft(id + name, rows, m);
  add('Sleeve', [
    [338, 282, 308, 20],
    [362, 260, 329, 53],
    [416, 229, 311, 72],
    [451, 216, 304, 79],
    [480, 196, 295, 85],
    [551, 181, 290, 84],
    [577, 192, 282, 72],
    [641, 152, 236, 79],
    [668, 147, 219, 86],
    [701, 147, 213, 82],
    [764, 132, 232, 78],
    [789, 134, 231, 69],
    [813, 158, 230, 51],
    [827, 163, 227, 39],
    [862, 163, 223, 36],
  ]);
  add('Hand', [
    [856, 167, 220, 28],
    [889, 166, 219, 32],
    [913, 166, 218, 31],
    [949, 178, 204, 23],
    [982, 201, 216, 10],
    [988, 209, 211, 0],
  ]);
  add('Strap', [
    [786, 250, 276, 6, 117],
    [882, 242, 265, 6, 103],
    [975, 239, 264, 5, 96],
  ]);
  add('Leg', [
    [828, 268, 438, 85],
    [900, 275, 437, 85],
    [1012, 300, 424, 68],
    [1110, 319, 420, 53],
    [1161, 318, 411, 51],
    [1236, 298, 404, 58, -14],
    [1304, 295, 403, 59, -19],
    [1400, 304, 391, 46, -12],
    [1500, 318, 377, 32],
    [1604, 322, 375, 30],
  ]);
  add('Shoe', [
    [1546, 327, 371, 22, 32],
    [1559, 314, 385, 49, 22],
    [1590, 306, 395, 61, 14],
    [1614, 297, 401, 80, 10],
    [1660, 297, 401, 89, 24],
    [1682, 294, 404, 103, 34],
    [1705, 285, 407, 125, 50],
    [1722, 281, 409, 132, 55],
    [1749, 281, 409, 128, 55],
    [1763, 304, 393, 107, 54],
    [1766, 345, 347, 0, 55],
  ]);
}
// Pack the baked textures into the exported GLB. Solid parts use vertex colours.
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const raw = Buffer.from(await new GLTFExporter().parseAsync(root, { binary: true }));
const end = 20 + raw.readUInt32LE(12);
const json = JSON.parse(raw.toString('utf8', 20, end));
let bin = raw.subarray(end + 8);
const pad = (b, c = 0) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4, c)]);
json.images = [];
json.textures = [];
for (const mat of json.materials) {
  const bytes = baked.get(mat.name);
  if (!bytes) continue;
  const bufferView =
    json.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: bytes.length }) - 1;
  bin = pad(Buffer.concat([bin, bytes]));
  const source = json.images.push({ mimeType: 'image/png', bufferView }) - 1;
  mat.pbrMetallicRoughness.baseColorTexture = { index: json.textures.push({ source }) - 1 };
}
json.buffers[0].byteLength = bin.length;
const data = pad(Buffer.from(JSON.stringify(json)), 32);
const uint = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n);
  return b;
};
writeFileSync(
  'src/renderer/chez.glb',
  Buffer.concat([
    Buffer.from('glTF'),
    uint(2),
    uint(28 + data.length + bin.length),
    uint(data.length),
    Buffer.from('JSON'),
    data,
    uint(bin.length),
    Buffer.from('BIN\0'),
    bin,
  ]),
);
