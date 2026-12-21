import * as T from 'three';
import { PNG } from 'pngjs';

const { sin, cos, PI, abs, exp, max, min, round } = Math;
const { lerp, smoothstep: smooth, clamp } = T.MathUtils;
const tau = PI * 2;
const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
const shade = (a, s) => a.map((c) => c * s);
const bell = (v) => exp(-v * v);
const point = (x, y, z) => new T.Vector3(x, 260 - y, z).multiplyScalar(0.001);

// Interpolate a set of cross-sections, keeping the knots at their exact heights.
function section(rows, y) {
  const i = rows.findIndex(([h]) => h >= y);
  if (i <= 0) return (i < 0 ? rows.at(-1) : rows[0]).slice(1);
  const a = rows[max(0, i - 2)],
    b = rows[i - 1],
    c = rows[i],
    d = rows[min(rows.length - 1, i + 1)];
  const span = c[0] - b[0];
  const t = (y - b[0]) / span;
  return b.slice(1).map((v, j) => {
    const k = j + 1;
    const m = ((c[k] - a[k]) * span) / (c[0] - a[0]);
    const n = ((d[k] - v) * span) / (d[0] - b[0]);
    return lerp(v, c[k], t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * m - t * n);
  });
}

// Each surface gets its own UV domain. No alpha key or cutout is needed to
// see the background through the space between the chin, mic and hair.
export function buildHead(root, baked, sample) {
  const head = new T.Group();
  head.name = 'Head';
  head.position.y = (1770 - 260) / 1000;
  root.add(head);

  function grid(name, nx, ny, surface, material, parent = head) {
    const pos = [],
      uv = [],
      index = [],
      colors = [];
    for (let j = 0; j <= ny; j++) {
      const row = surface(j / ny);
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const [p, color, tex = [u, j / ny]] = row(u);
        pos.push(...p);
        uv.push(...tex);
        if (color)
          colors.push(...new T.Color().setRGB(...color.map((v) => clamp(v / 255, 0, 1)), T.SRGBColorSpace));
        if (i && j) {
          const k = j * (nx + 1) + i;
          index.push(k - nx - 2, k - 1, k, k - nx - 2, k, k - nx - 1);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setIndex(index);
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    if (colors.length) geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    // A duplicated UV boundary at a pointed end can have one collapsed
    // triangle. Use the neighbouring face's normal for that vertex.
    const normal = geo.attributes.normal;
    for (let i = 0; i < normal.count; i++) {
      if (!normal.getX(i) && !normal.getY(i) && !normal.getZ(i)) {
        const next = i < nx + 1 ? i + nx + 1 : i - nx - 1;
        normal.copyAt(i, normal, next);
      }
    }
    const mesh = new T.Mesh(geo, material);
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  function paint(name, width, height, paintRow) {
    const png = new PNG({ width, height });
    for (let y = 0; y < height; y++) {
      const row = paintRow(y / (height - 1));
      for (let x = 0; x < width; x++) {
        const rgb = row(x / (width - 1));
        const offset = (y * width + x) * 4;
        for (let n = 0; n < 3; n++) png.data[offset + n] = clamp(round(rgb[n]), 0, 255);
        png.data[offset + 3] = 255;
      }
    }
    baked.set(name, PNG.sync.write(png));
    return new T.MeshBasicMaterial({ name, side: T.DoubleSide });
  }
  function tex(which, x, y, fallback = [66, 48, 53]) {
    const p = sample(which, x, y);
    return p[3] < 0.35 ? fallback : p.slice(0, 3).map((c) => c / p[3]);
  }
  const solid = new T.MeshBasicMaterial({ name: 'Sculpted', vertexColors: true, side: T.DoubleSide });

  // Width, tip and underside of the mandible are independent of the bob.
  // The lower jaw travels forward as it narrows to the chin.
  const skull = [
    [44, 0, 16, 16],
    [70, 72, 88, -60],
    [104, 94, 110, -83],
    [140, 97, 113, -89],
    [165, 96, 109, -86],
    [183, 92, 109, -78],
    [198, 86, 113, -66],
    [211, 79, 111, -50],
    [222, 71, 109, -26],
    [233, 61, 106, -3],
    [243, 48, 101, 15],
    [251, 34, 99, 36],
    [259, 19, 97, 67],
    [264, 8, 94, 83],
    [265, 0, 90, 90],
  ];
  // Preserve the eyes and blush. The lower edge, mouth, headset and
  // temple hair are built separately and must not be printed on the cheeks.
  const skinWindow = [
    [100, 414, 458],
    [133, 400, 469],
    [147, 392, 478],
    [159, 379, 505],
    [171, 369, 503],
    [188, 379, 488],
    [201, 390, 479],
    [214, 394, 483],
    [228, 401, 485],
    [239, 412, 474],
    [251, 428, 460],
    [262, 438, 448],
  ];
  const faceRow = (v) => {
    const y = lerp(44, 265, v);
    const [w, front, rear] = section(skull, y);
    const [left, right] = section(skinWindow, y);
    return (u) => {
      const a = (u - 0.5) * tau;
      const x = w * sin(a);
      const f = cos(a);
      let z = lerp(rear, front, 0.5 + 0.5 * f);
      if (f > 0) {
        z += 8.2 * bell(x / 12) * bell((y - 198) / 8.5) + 3 * bell(x / 11) * bell((y - 189) / 15);
        z += 3.5 * bell(x / 21) * bell((y - 225) / 8) - 2 * bell((abs(x) - 41) / 24) * bell((y - 174) / 12);
        z += 2.8 * bell((abs(x) - 47) / 26) * bell((y - 201) / 20);
      }
      return { x, y, z, f, left, right };
    };
  };
  const faceMat = paint('Complexion', 1280, 512, (v) => {
    const row = faceRow(v);
    return (u) => {
      const { x, y, f, left, right } = row(u);
      const tx = x + 440;
      let c = mix([253, 211, 197], [240, 156, 139], 0.63 * bell((abs(x) - 56) / 26) * bell((y - 193) / 18));
      const edge = min(tx - left, right - tx);
      if (f > 0 && edge > 0 && y > 100 && y < 262) {
        let weight = smooth(edge, 0, 4) * smooth(y, 151, 162);
        // Keep both lash lines clear of the old fringe on the nose bridge.
        const along = max(1 - smooth(tx, 411, 416), smooth(tx, 453, 459));
        weight *= lerp(along, 1, smooth(y, 189, 196)) * (1 - smooth(y, 210, 217));
        if (tx < 440) weight *= 1 - smooth(tx, 400, 407) * (1 - smooth(y, 161, 171));
        c = mix(c, tex(0, tx, y), weight);
      }
      const browX = (abs(x) - 41) / 28;
      const browY = 145 - 4.9 * (1 - browX * browX) - x * 0.087;
      const brow = bell((y - browY) / 1.07) * (1 - smooth(abs(browX), 0.52, 1.04));
      c = mix(c, [59, 33, 36], brow * smooth(f, 0.2, 0.6));
      const light = smooth(f, -0.09, 0.73);
      c = mix([179, 96, 89], c, 0.23 + 0.77 * light);
      return shade(
        c,
        1 - 0.13 * (1 - smooth(y, 110, 175)) - 0.12 * bell((abs(x) - 75) / 12) * bell((y - 179) / 33),
      );
    };
  });
  grid(
    'Face',
    144,
    114,
    (v) => {
      const row = faceRow(v);
      return (u) => {
        const { x, y, z } = row(u);
        return [point(x, y, z)];
      };
    },
    faceMat,
  );

  for (const side of [-1, 1]) {
    grid(
      side < 0 ? 'EarR' : 'EarL',
      36,
      24,
      (v) => {
        const y = lerp(165, 212, v);
        const r = sin(v * PI) ** 0.65;
        return (u) => {
          const a = u * tau;
          const x = 85 + r * (10 - 3 * bell((v - 0.52) / 0.26)) * cos(a);
          const z = 14 + r * 15 * sin(a) + v * 16;
          const c = mix([238, 154, 134], [166, 82, 72], 0.9 * bell((v - 0.47) / 0.22) * bell(sin(a) / 0.64));
          return [point(side * x, y, z), shade(c, 0.75 + 0.24 * cos(a))];
        };
      },
      solid,
    );
  }

  // The neck is attached to the torso, not the chin, so nodding opens the gap.
  const neck = new T.Group();
  neck.name = 'Neck';
  neck.position.y = head.position.y;
  root.add(neck);
  const neckRows = [
    [204, 33, 3, 33],
    [239, 35, 3, 36],
    [254, 34, 2, 35],
    [280, 33, 0, 35],
    [285, 37, 0, 38],
    [307, 44, 0, 44],
    [329, 60, 0, 54],
  ];
  grid(
    'Throat',
    64,
    42,
    (v) => {
      const y = lerp(204, 329, v);
      const [r, z, d] = section(neckRows, y);
      return (u) => {
        const a = (u - 0.5) * tau;
        const c = mix(
          [145, 72, 68],
          [251, 195, 177],
          0.12 + 0.86 * smooth(y, 237, 288) * (0.65 + 0.35 * cos(a - 0.48)),
        );
        const knit = shade([45, 34, 39], 0.95 + 0.045 * sin(a * 66) + 0.06 * cos(a));
        return [point(r * sin(a), y, z + d * cos(a)), mix(c, knit, smooth(y, 276, 278))];
      };
    },
    solid,
    neck,
  );

  // A horseshoe cross-section opens progressively over the temples. The
  // underside turns back in towards the nape, well behind the jaw.
  // height, half-width, depth, centre, angular cut at the hairline
  const bob = [
    [5, 0, 0, -12, 0],
    [9, 32, 31, -12, 0],
    [24, 67, 65, -10, 0],
    [53, 99, 100, -6, 0],
    [83, 116, 123, -4, 0],
    [102, 121, 132, -4, 0.16],
    [128, 126, 139, -5, 0.44],
    [154, 130, 141, -8, 0.66],
    [170, 132, 142, -9, 0.82],
    [186, 135, 140, -9, 1.21],
    [204, 132, 134, -10, 1.35],
    [223, 120, 125, -10, 1.46],
    [239, 102, 114, -12, 1.57],
    [250, 80, 95, -16, 1.79],
    [259, 49, 66, -18, 2.14],
    [264, 14, 39, -20, PI],
  ];
  function bobRow(v) {
    const y = lerp(5, 264, v);
    const [w, d, z, cut] = section(bob, y);
    return (u) => {
      const a = lerp(max(0, cut), tau - max(0, cut), u);
      const side = a > PI ? -1 : 1;
      const arc = min(a, tau - a);
      const rim = (1 - smooth(arc - cut, 0, 0.42)) * smooth(y, 143, 194);
      const lift = smooth(y, 214, 257);
      const flutes = 0.56 * sin(a * 22 + y * 0.052) + 0.44 * sin(a * 15 - y * 0.039);
      const flow = (smooth(y, 78, 180) * 2 + lift * 3.4) * flutes;
      const x = (w + flow - 26 * rim) * sin(a);
      const depth = z + (d + flow) * cos(a);
      return { x, y: y + lift * flutes * 3, z: depth, a: arc, side, rim, w };
    };
  }
  const bobColor = (v) => {
    const row = bobRow(v);
    const cut = section(bob, lerp(5, 264, v))[3];
    return (u) => {
      const { x, y, a, side, rim, w } = row(u);
      const low = smooth(y, 110, 177);
      const first = (side > 0 ? 462 : 430) - 13 * smooth(y, 215, 243);
      const t = (cos(cut) - cos(a)) / max(0.15, cos(cut) + 0.7);
      const sideX = lerp(495 - 115 * cos(a), lerp(first, 558, clamp(t, 0, 1.05)), low);
      const sx = min(sideX, 558 - 34 * smooth(y, 228, 259));
      let around = tex(side > 0 ? 2 : 3, side > 0 ? sx : 887 - sx, y);
      if (side > 0) {
        // Use the unadorned hair from the opposite temple under the clips.
        const bare = tex(3, 887 - sx, y);
        const area = min(sx - 376, 495 - sx, y - 50, 145 - y);
        bare[0] += 42 * smooth(y, 50, 136);
        around = mix(around, bare, smooth(area, 0, 18));
      }
      const front = tex(0, 438 + clamp(x, -w * 0.87, 28), max(6, y));
      const back = tex(1, 443 - 0.87 * x, min(y, 247));
      const blend = side > 0 ? 0.23 : 0.56;
      const start = blend * (0.74 + 0.26 * smooth(y, 16, 60));
      const end = lerp(2.22, 1.92, smooth(y, 200, 257));
      const c = mix(
        mix(front, around, smooth(a, start - 0.16, start + 0.16)),
        back,
        smooth(a, end - 0.23, end + 0.23),
      );
      return shade(c, 1 - 0.19 * rim - 0.16 * smooth(y, 238, 264));
    };
  };
  const bobMat = paint('BobColor', 1792, 540, bobColor);
  function hairTone(p) {
    const y = clamp(260 - p.y * 1000, 5, 262);
    const [w, d, z, cut] = section(bob, y);
    const a = Math.atan2((abs(p.x) * 1000) / w, (p.z * 1000 - z) / d);
    const u = clamp((a - cut) / (tau - 2 * cut), 0, 0.5);
    return bobColor((y - 5) / 259)(p.x > 0 ? u : 1 - u);
  }
  grid(
    'Bob',
    168,
    108,
    (v) => {
      const row = bobRow(v);
      return (u) => {
        const { x, y, z } = row(u);
        return [point(x, y, z)];
      };
    },
    bobMat,
  );

  // Rounded enamel tiles sit on the curve of the temple. Each ring
  // runs around a bevel, from the dark mounting through to the highlight.
  function clip(name, a, height, width, length, enamel) {
    const bevel = [
      [0, 0, -3],
      [0.23, 1, -1],
      [0.48, 1, 3],
      [0.67, 0.88, 5],
      [0.85, 0.78, 5.5],
      [1, 0, 6],
    ];
    grid(
      name,
      40,
      16,
      (v) => {
        const [radius, distance] = section(bevel, v);
        const corner = (n) => Math.sign(n) * abs(n) ** 0.29;
        return (u) => {
          const across = corner(sin(u * tau)),
            down = corner(cos(u * tau));
          const s = 0.5 * width * radius * across,
            t = 0.5 * length * radius * down;
          const arc = a + (0.94 * s + 0.34 * t) / 119;
          const y = height - 0.34 * s + 0.94 * t;
          const [w, d, z] = section(bob, y);
          const p = point((w + distance) * sin(arc), y, z + (d + distance) * cos(arc));
          const c = mix([49, 32, 38], enamel, smooth(v, 0.39, 0.61));
          const light = 1 - 0.24 * down * bell((v - 0.62) / 0.12);
          const glint = bell((s - 3) / 2.3) * bell((t + 4) / 1.8);
          return [p, mix(shade(c, light), [255, 241, 225], glint)];
        };
      },
      solid,
    );
  }
  for (const [i, arc] of [0.638, 0.753, 0.882, 1.027].entries()) {
    clip('Barrette' + i, arc, 99 - i * 5.2, 10 + 1.55 * i, 14 + 2.2 * i, [248, 229, 218]);
  }
  clip('CoralPin', 1.117, 109, 25, 26, [244, 73, 61]);

  // The fringe is a collection of curved, individually tapered locks. Each
  // has an outer ridge and an inner surface, with a different depth at the tip.
  const fringeMat = paint('FringeColor', 610, 410, (v) => (u) => {
    const x = 289 + u * 305,
      y = 5 + v * 205;
    // The barrette belongs to the side of the bob.
    const clean = smooth(x, 461, 471) * (1 - smooth(y, 125, 141)) * smooth(y, 50, 68);
    const c = mix(tex(0, x, y), shade(tex(0, 421 - (x - 468) * 0.61, y), 1.05), clean);
    c[0] += 7 * clean;
    if (y > 100 && c[0] > 172 && c[1] > 106) return tex(0, x > 470 ? 467 : 435, min(y, 148));
    return c;
  });
  function fringe(name, rows, bias) {
    grid(
      name,
      40,
      52,
      (v) => {
        const y = lerp(rows[0][0], rows.at(-1)[0], v);
        const [l, r] = section(rows, y);
        const [w, d, z] = section(bob, y);
        return (u) => {
          const angle = tau * (u - 0.5);
          const t = sin(angle);
          const tx = lerp(l, r, 0.5 + 0.5 * t);
          const x = tx - 440;
          const thick = min(1, (r - l) / 28) * smooth(v, 0, 0.24) * (1 - 0.55 * smooth(v, 0.62, 1));
          const depth =
            z +
            d * Math.sqrt(max(0.04, 1 - (x / w) ** 2)) +
            bias * smooth(v, 0, 0.68) +
            (7 * cos(angle) - 3) * thick -
            6 * (1 - smooth(v, 0, 0.32)) -
            14 * smooth(y, 120, 185) +
            10 * smooth(abs(x), 62, 113) * smooth(y, 145, 192);
          const c =
            (1 - 0.34 * (1 - smooth(cos(angle), -0.3, 0.36))) *
            (1 - 0.16 * smooth(x, 22, 55) * (1 - smooth(y, 115, 146)));
          return [point(x, y, depth), shade([255, 255, 255], c), [(tx - 289) / 305, (y - 5) / 205]];
        };
      },
      fringeMat,
    );
  }
  fringeMat.vertexColors = true;
  fringe(
    'FringeLeft',
    [
      [54, 377, 430],
      [87, 361, 406],
      [115, 354, 396],
      [151, 350, 382],
      [174, 341, 364],
      [188, 334, 347],
      [198, 325, 325],
    ],
    12,
  );
  fringe(
    'FringeRight',
    [
      [55, 434, 477],
      [85, 445, 494],
      [111, 455, 508],
      [137, 473, 518],
      [153, 496, 534],
      [160, 518, 545],
      [164, 551, 551],
    ],
    11,
  );
  fringe(
    'FringeCentre',
    [
      [49, 413, 440],
      [77, 399, 455],
      [109, 395, 453],
      [133, 397, 450],
      [157, 407, 443],
      [171, 420, 444],
      [179, 438, 451],
      [182, 457, 457],
    ],
    6,
  );

  // Sweep a closed elliptical section along a 3D guide. The local frame
  // follows the bend so the tips can curl up off the silhouette.
  function sweep(name, keys, axis, depth, pigment, steps = 32) {
    const curve = new T.CatmullRomCurve3(keys.map(([x, y, z]) => point(x, y, z)));
    const sizes = keys.map(([, , , w], i) => [i / (keys.length - 1), w]);
    const normal = new T.Vector3(...axis).normalize();
    return grid(
      name,
      20,
      steps,
      (t) => {
        const center = curve.getPoint(t);
        const tangent = curve.getTangent(t);
        const across = tangent.clone().cross(normal).normalize();
        const out = across.clone().cross(tangent);
        const r = max(0, section(sizes, t)[0]) * 0.001;
        return (u) => {
          const a = tau * u;
          const p = center
            .clone()
            .addScaledVector(across, r * sin(a))
            .addScaledVector(out, r * depth * cos(a));
          return [p, pigment(sin(a), cos(a), t, p)];
        };
      },
      solid,
    );
  }
  // Wisps on opposite sides have different partings and curl lengths.
  for (const side of [-1, 1]) {
    const red = side > 0;
    const prefix = red ? 'Coral' : 'Chestnut';
    const roots = red ? [98, 64, 70] : [66, 50, 54];
    const ends = red ? [197, 75, 70] : [143, 67, 65];
    function lock(id, keys, tint, angle, light = 1) {
      sweep(
        prefix + id,
        keys.map(([x, y, z, w]) => [x * side, y, z, w * (id === 'Temple' ? 1 : 0.82)]),
        [side * sin(angle), 0, cos(angle)],
        0.42,
        (s, f, t, p) => {
          const c = mix(roots, ends, lerp(tint * 0.16, tint, smooth(t, 0.13, 0.95)));
          const spec =
            29 * bell((s - 0.46) / 0.14) * bell((t - 0.54) / 0.25) + 15 * bell((t - 0.35 + s * 0.044) / 0.05);
          const tone =
            0.42 +
            0.5 * smooth(f, -0.13, 0.37) +
            0.15 * max(f, 0) +
            0.08 * s -
            0.12 * bell((s + 0.34) / 0.12);
          const color = c.map((channel) => light * (tone * channel + spec));
          const rootFade = smooth(1000 * abs(p.x), 78, 105) * (1 - smooth(t, 0.54, 1));
          const layer = shade(hairTone(p), 0.79 + 0.24 * max(f, 0));
          return mix(color, layer, 0.92 * rootFade);
        },
      );
    }
    lock(
      'Sideburn',
      [
        [88, 129, 75, 0],
        [102, 152, 62, 11],
        [107, 162, 50, 9],
        [117, 169, 36, 6],
        [125, 169, 27, 0],
      ],
      0.54,
      0.9,
    );
    lock(
      'Temple',
      [
        [74, 112, 83, 4],
        [84, 151, 80, 14],
        [84, 180, 72, 16],
        [73, 199, 79, 8],
        [52, red ? 207 : 211, 88, 0],
      ],
      0.38,
      0.67,
    );
    lock(
      'Wisp',
      [
        [91, 150, 62, 2],
        [96, 179, 50, 12],
        [89, 204, 53, 13],
        [77, 219, 58, 6],
        [56, 220, 70, 0],
      ],
      0.38,
      0.85,
      0.85,
    );
    lock(
      'Cheek',
      [
        [102, 179, 14, 4],
        [99, 207, 12, 16],
        [88, 228, 17, 12],
        [75, 236, 21, 6],
        [66, 233, 29, 0],
      ],
      0.83,
      0.92,
    );
    lock(
      'Outer',
      [
        [109, 118, 24, 1],
        [123, 159, 10, 14],
        [130, 191, -9, 14],
        [129, 220, -26, 10],
        [115, 239, -28, 6],
        [101, red ? 244 : 240, -22, 0],
      ],
      0.94,
      1.14,
    );
    lock(
      'Curl',
      [
        [94, 89, 47, 0],
        [114, 133, 43, 9],
        [131, 160, 30, 9],
        [144, red ? 179 : 185, 11, 5],
        [155, red ? 183 : 189, -1, 2.4],
        [162, red ? 177 : 184, -6, 0],
      ],
      0.81,
      0.68,
      1.07,
    );
    lock(
      'Tuft',
      [
        [84, 126, 40, 0],
        [123, 152, 5, 7],
        [139, 182, -32, 5],
        [145, 197, -64, 3],
        [142, 197, -80, 0],
      ],
      1,
      1.21,
    );
    lock(
      'Tip',
      [
        [119, 182, -16, 1],
        [124, 207, 1, 13],
        [117, 231, 3, 9],
        [106, 244, 10, 6],
        [91, 252, 11, 0],
      ],
      1,
      0.68,
      0.94,
    );
    lock(
      'Lower',
      [
        [104, 191, -7, 4],
        [108, 214, 4, 13],
        [95, 239, 8, 11],
        [79, 251, 8, 6],
        [68, 250, 15, 0],
      ],
      0.96,
      0.6,
    );
    lock(
      'Nape',
      [
        [88, 196, -15, 3],
        [90, 225, -7, 13],
        [78, 243, -2, 9],
        [65, 254, 5, 4],
        [55, 263, 9, 0],
      ],
      0.92,
      0.52,
      0.85,
    );
    lock(
      'Back',
      [
        [32, 44, -56, 0],
        [49, 85, -96, 9],
        [78, 127, -115, 7],
        [100, 146, -103, 6],
        [119, red ? 148 : 145, -83, 3],
        [130, red ? 142 : 140, -66, 0],
      ],
      0.38,
      2.18,
    );
    lock(
      'Flick',
      [
        [97, 137, -51, 0],
        [124, 177, -64, 10],
        [125, 202, -73, 6],
        [117, 222, -78, 3],
        [103, 229, -85, 0],
      ],
      0.88,
      2.0,
    );
    lock(
      'Stray',
      [
        [119, 169, -20, 0],
        [140, 198, -22, 4],
        [141, 219, -20, 2],
        [133, 234, -14, 1.4],
        [123, 239, -8, 0],
      ],
      0.8,
      0.84,
    );
    lock(
      'NapeWisp',
      [
        [72, 190, -36, 2],
        [91, 220, -45, 10],
        [88, 245, -40, 8],
        [73, 258, -34, 5],
        [59, 265, -20, 0],
      ],
      0.96,
      0.82,
    );
    lock(
      'Under',
      [
        [84, 185, -65, 3],
        [95, 215, -69, 11],
        [86, 237, -69, 12],
        [75, 251, -62, 7],
        [60, 264, -58, 0],
      ],
      0.9,
      1.95,
    );
  }

  sweep(
    'FringeFine',
    [
      [-62, 98, 93, 0],
      [-60, 130, 113, 3],
      [-62, 155, 111, 1.8],
      [-67, 169, 105, 0.9],
      [-75, 177, 99, 0],
    ],
    [0, 0, 1],
    0.38,
    (s, f) => shade([84, 55, 59], 0.7 + 0.3 * f),
  );
  sweep(
    'BangTip',
    [
      [-24, 120, 128, 0],
      [-22, 149, 137, 6],
      [-15, 170, 134, 3.8],
      [-6, 181, 125, 1.8],
      [5, 186, 118, 0],
    ],
    [0, 0, 1],
    0.44,
    (s, f, t) => shade([104, 65, 68], 0.69 + 0.38 * f),
  );
  sweep(
    'BrowWisp',
    [
      [9, 117, 129, 0],
      [7, 141, 136, 4],
      [6, 162, 132, 2.1],
      [10, 171, 126, 1.1],
      [16, 175, 121, 0],
    ],
    [0, 0, 1],
    0.5,
    (s, f) => shade([100, 64, 65], 0.63 + 0.42 * f),
  );

  // The earpiece and the boom have real silhouettes and parallax.
  const metal = (c) => (s, f) => shade(c, 0.65 + 0.32 * max(0, f) + 0.22 * bell((s - 0.54) / 0.25));
  function capsule(name, start, end, radius, c) {
    const from = new T.Vector3(...start),
      to = new T.Vector3(...end);
    const dir = to.clone().sub(from).normalize();
    const keys = [-1, -0.7, 0, 0, 0.7, 1].map((s, i) => [
      ...(i < 3 ? from : to).clone().addScaledVector(dir, s * radius),
      radius * Math.sqrt(1 - s * s),
    ]);
    sweep(name, keys, [1, 0, 0.46], 0.62, metal(c), 30);
  }
  capsule('EarPad', [101, 182, 23], [99, 205, 45], 14, [46, 34, 41]);
  capsule('EarTrim', [106, 181, 25], [104, 203, 46], 11, [250, 235, 223]);
  capsule('EarInset', [112, 183, 28], [110, 197, 43], 7, [46, 36, 43]);
  capsule('EarLED', [116, 184, 30], [115, 191, 38], 1.7, [255, 102, 83]);
  sweep(
    'MicBoom',
    [
      [104, 201, 45, 2.6],
      [97, 215, 62, 2.5],
      [84, 224, 83, 2.4],
      [63, 232, 102, 2.1],
      [42, 237, 114, 2],
    ],
    [0, 1, 0],
    1,
    metal([47, 38, 44]),
  );
  capsule('MicTip', [48, 236, 112], [34, 239, 117], 3.7, [51, 43, 48]);
}
