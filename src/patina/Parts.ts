import type { BakeOptions } from '@helpsl/patina';

/** The parts the Patina page shows a material on: closed solids in metres, y up, split into their faces. */
export interface Part {
  mesh: { positions: number[], normals: number[], uvs: number[], indices: number[], faces: number[] };
  /** Where hands rest on it. */
  contacts: NonNullable<BakeOptions['contacts']>;
  /** How far out the view starts, metres. */
  distance: number;
  /** How much coarser its texels are than a hand-sized part's. */
  coarser: number;
  /** Its three faces, across x, y and z, have a tile each that repeats, metres along a side; its uvs count tiles. */
  tile?: number;
}

type V3 = [number, number, number];
type Vertex = [V3, V3, number, number];
const Around = 64;

const add = (a: V3, b: V3, by = 1): V3 => [a[0] + by * b[0], a[1] + by * b[1], a[2] + by * b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

class Solid {
  positions: number[] = [];
  normals: number[] = [];
  uvs: number[] = [];
  indices: number[] = [];
  faces: number[] = [];

  /** A face: its vertices (position, normal, distance over it), and its triangles, counter-clockwise from outside. */
  private face(vertices: Vertex[], triangles: number[]) {
    const base = this.positions.length / 3;
    for (const [p, n, u, v] of vertices) {
      this.positions.push(...p);
      this.normals.push(...n);
      this.uvs.push(u, v);
    }
    this.faces.push(this.indices.length, triangles.length);
    this.indices.push(...triangles.map((i) => base + i));
  }

  /** A flat face with these corners. */
  private polygon(corners: V3[], normal: V3, triangles?: number[]) {
    const u = unit(cross(Math.abs(normal[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], normal)), v = cross(normal, u);
    this.face(corners.map((p) => [p, normal, dot(add(p, corners[0], -1), u), dot(add(p, corners[0], -1), v)]),
      triangles ?? corners.slice(2).flatMap((_, i) => [0, i + 1, i + 2]));
  }

  /** A curved face: `at` over a grid of columns by rows, its normals from its own slopes; `u` and `v`: its size, over which uvs run. */
  private grid(columns: number, rows: number, u: number, v: number, at: (i: number, j: number) => V3) {
    const vertices: Vertex[] = [], triangles: number[] = [];
    const clamped = (i: number, j: number) => at(Math.max(0, Math.min(columns, i)), Math.max(0, Math.min(rows, j)));
    for (let j = 0; j <= rows; ++j)
      for (let i = 0; i <= columns; ++i) {
        const n = unit(cross(add(clamped(i + 1, j), clamped(i - 1, j), -1), add(clamped(i, j + 1), clamped(i, j - 1), -1)));
        vertices.push([at(i, j), n, u * i / columns, v * j / rows]);
        if (i < columns && j < rows) {
          const a = j * (columns + 1) + i, b = a + columns + 1;
          triangles.push(a, a + 1, b + 1, a, b + 1, b);
        }
      }
    this.face(vertices, triangles);
  }

  box(lo: V3, hi: V3) {
    return this.cut(lo, hi, []);
  }

  /** A box less what lies beyond each plane (outward normal, distance along it). */
  cut(lo: V3, hi: V3, planes: [V3, number][]) {
    const sides: [V3, number][] = [0, 1, 2].flatMap((axis) => [hi, lo].map((corner, side): [V3, number] => {
      const n: V3 = [0, 0, 0];
      n[axis] = side ? -1 : 1;
      return [n, side ? -corner[axis] : corner[axis]];
    }));
    const all = [...sides, ...planes.map(([n, d]): [V3, number] => [unit(n), d])];
    all.forEach(([n, d], which) => {
      // A square of that plane much bigger than the box, cut by all the others.
      const u = unit(cross(Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], n)), v = cross(n, u), middle: V3 = [n[0] * d, n[1] * d, n[2] * d];
      let corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => add(add(middle, u, a), v, b));
      all.forEach(([m, e], other) => {
        if (other === which)
          return;
        corners = corners.flatMap((p, i) => {
          const q = corners[(i + 1) % corners.length], here = dot(p, m) - e, there = dot(q, m) - e;
          const kept = here <= 1e-9 ? [p] : [];
          return (here > 1e-9) !== (there > 1e-9) && Math.abs(here - there) > 1e-12 ? [...kept, add(p, add(q, p, -1), here / (here - there))] : kept;
        });
      });
      corners = corners.filter((p, i) => Math.hypot(...add(p, corners[(i + 1) % corners.length], -1)) > 1e-7);
      if (corners.length > 2)
        this.polygon(corners, n);
    });
    return this;
  }

  /** A cylinder along `axis` (0 x, 1 y, 2 z) from one end's middle. */
  cylinder(from: V3, axis: number, length: number, radius: number) {
    const b = (axis + 1) % 3, c = (axis + 2) % 3;
    const at = (angle: number, along: number, r: number): V3 => {
      const p: V3 = [...from];
      p[axis] += along;
      p[b] += r * Math.cos(angle);
      p[c] += r * Math.sin(angle);
      return p;
    };
    const angles = Array.from({ length: Around + 1 }, (_, i) => i / Around * 2 * Math.PI);
    const out = (angle: number): V3 => {
      const n: V3 = [0, 0, 0];
      n[b] = Math.cos(angle);
      n[c] = Math.sin(angle);
      return n;
    };
    const side: number[] = [];
    for (let i = 0; i < Around; ++i)
      side.push(2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1);
    this.face(angles.flatMap((a): Vertex[] => [[at(a, 0, radius), out(a), a * radius, 0], [at(a, length, radius), out(a), a * radius, length]]), side);
    for (const end of [0, 1]) {
      const n: V3 = [0, 0, 0];
      n[axis] = end ? 1 : -1;
      const rim = angles.slice(0, -1).map((a): Vertex => [at(a, end * length, radius), n, radius * Math.cos(a), radius * Math.sin(a)]);
      const fan: number[] = [];
      for (let i = 1; i <= Around; ++i)
        fan.push(0, ...end ? [i, i % Around + 1] : [i % Around + 1, i]);
      this.face([[at(0, end * length, 0), n, 0, 0], ...rim], fan);
    }
    return this;
  }

  /** A box with a round hole straight down through it. */
  drilled(lo: V3, hi: V3, x: number, z: number, radius: number) {
    for (const n of [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]] as V3[]) {
      const side = new Solid().box(lo, hi);
      for (let f = 0; f < side.faces.length; f += 2) {
        const first = side.indices[side.faces[f]];
        if (dot(side.normals.slice(3 * first, 3 * first + 3) as V3, n) > 0.9)
          this.polygon(Array.from({ length: 4 }, (_, i) => side.positions.slice(3 * (first + i), 3 * (first + i) + 3) as V3), n);
      }
    }
    // (the corners' own angles among the others, so that the rim round the hole meets them)
    const corners = [[hi[0], hi[2]], [lo[0], hi[2]], [lo[0], lo[2]], [hi[0], lo[2]]].map(([a, b]) => (Math.atan2(b - z, a - x) + 2 * Math.PI) % (2 * Math.PI));
    const angles = [...Array.from({ length: Around }, (_, i) => i / Around * 2 * Math.PI), ...corners].sort((a, b) => a - b).filter((a, i, all) => i === 0 || a - all[i - 1] > 1e-6);
    const n = angles.length;
    const rim = (a: number, y: number): V3 => {
      const c = Math.cos(a), s = Math.sin(a);
      const far = Math.min(c > 0 ? (hi[0] - x) / c : c < 0 ? (lo[0] - x) / c : Infinity, s > 0 ? (hi[2] - z) / s : s < 0 ? (lo[2] - z) / s : Infinity);
      return [x + far * c, y, z + far * s];
    };
    for (const [y, up] of [[hi[1], 1], [lo[1], -1]]) {
      const inner = angles.map((a): V3 => [x + radius * Math.cos(a), y, z + radius * Math.sin(a)]);
      const ring = angles.flatMap((_, i) => {
        const j = (i + 1) % n;
        return up > 0 ? [i, j, n + j, i, n + j, n + i] : [i, n + j, j, i, n + i, n + j];
      });
      this.polygon([...inner, ...angles.map((a) => rim(a, y))], [0, up, 0], ring);
    }
    const height = hi[1] - lo[1], bore = [...angles, angles[0] + 2 * Math.PI];
    this.face(bore.flatMap((a): Vertex[] => [0, 1].map((k): Vertex => [[x + radius * Math.cos(a), lo[1] + k * height, z + radius * Math.sin(a)], [-Math.cos(a), 0, -Math.sin(a)], a * radius, k * height])),
      bore.slice(1).flatMap((_, i) => [2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1]));
    return this;
  }

  /** A box whose top is broken: `height` over it. */
  broken(lo: V3, hi: V3, height: (x: number, z: number) => number) {
    const n = 88, x = (i: number) => lo[0] + (hi[0] - lo[0]) * i / n, z = (j: number) => lo[2] + (hi[2] - lo[2]) * j / n;
    const top = (i: number, j: number): V3 => [x(i), height(x(i), z(j)), z(j)];
    this.grid(n, n, hi[2] - lo[2], hi[0] - lo[0], (i, j) => top(j, i));
    const wall = (normal: V3, along: (i: number) => V3) => {
      const corners = Array.from({ length: n + 1 }, (_, i) => along(i));
      const foot = corners.map((p): V3 => [p[0], lo[1], p[2]]);
      this.polygon([...foot, ...corners], normal, foot.slice(1).flatMap((_, i) => [i, i + 1, n + 2 + i, i, n + 2 + i, n + 1 + i]));
    };
    wall([0, 0, 1], (i) => top(i, n));
    wall([0, 0, -1], (i) => top(n - i, 0));
    wall([1, 0, 0], (i) => top(n, n - i));
    wall([-1, 0, 0], (i) => top(0, i));
    this.polygon([[lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]], [hi[0], lo[1], hi[2]], [lo[0], lo[1], hi[2]]], [0, -1, 0]);
    return this;
  }

  /** A ball, as a cube's six faces blown up. */
  ball(centre: V3, radius: number) {
    const n = 20, size = radius * Math.PI / 2;
    for (let axis = 0; axis < 3; ++axis)
      for (const side of [1, -1])
        this.grid(n, n, size, size, (i, j) => {
          const p: V3 = [0, 0, 0];
          p[axis] = side;
          p[(axis + 1) % 3] = side * Math.tan((i / n - 0.5) * Math.PI / 2);
          p[(axis + 2) % 3] = Math.tan((j / n - 0.5) * Math.PI / 2);
          return add(centre, unit(p), radius);
        });
    return this;
  }

  /** A sheet `thick` metres thick: a line (x, y), drawn out along z. */
  sheet(line: (t: number) => [number, number], steps: number, lo: number, hi: number, thick: number) {
    const points = Array.from({ length: steps + 1 }, (_, i) => line(i / steps));
    const across = (i: number): [number, number] => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(steps, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    };
    const at = (i: number, z: number, side: number): V3 => [points[i][0] + side * thick / 2 * across(i)[0], points[i][1] + side * thick / 2 * across(i)[1], z];
    const long = points.slice(1).reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
    const rows = 8, z = (j: number) => lo + (hi - lo) * j / rows;
    this.grid(rows, steps, hi - lo, long, (i, j) => at(j, z(i), 1));
    this.grid(rows, steps, hi - lo, long, (i, j) => at(j, z(rows - i), -1));
    for (const side of [0, 1]) {
      const edge = Array.from({ length: steps + 1 }, (_, i) => i);
      const line2 = [...edge.map((i) => at(i, side ? hi : lo, -1)), ...edge.map((i) => at(i, side ? hi : lo, 1))];
      const quads = edge.slice(1).flatMap((_, i) => side ? [i, i + 1, steps + 2 + i, i, steps + 2 + i, steps + 1 + i] : [i, steps + 2 + i, i + 1, i, steps + 1 + i, steps + 2 + i]);
      this.polygon(line2, [0, 0, side ? 1 : -1], quads);
    }
    for (const end of [0, steps]) {
      const [nx, ny] = across(end), out: V3 = end ? [ny, -nx, 0] : [-ny, nx, 0];
      const c = [at(end, lo, -1), at(end, lo, 1), at(end, hi, 1), at(end, hi, -1)];
      this.polygon(end ? c : [...c].reverse(), out);
    }
    return this;
  }

  as(contacts: Part['contacts'], distance: number, coarser = 1): Part {
    const { positions, normals, uvs, indices, faces } = this;
    return { mesh: { positions, normals, uvs, indices, faces }, contacts, distance, coarser };
  }
}

/** A number from 0 to 1 for a corner of a grid: the same each time. */
function Chance(i: number, j: number, salt: number) {
  let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** A broken face's height: ridges with nothing regular about them, each lot finer and turned from the last. `size`: how far apart the widest are. */
function Rough(x: number, z: number, size = 0.05) {
  let height = 0;
  for (let k = 0; k < 4; ++k) {
    const turn = 0.6 + 1.1 * k, cell = size / 1.9 ** k;
    const u = (x * Math.cos(turn) + z * Math.sin(turn)) / cell + 40, v = (z * Math.cos(turn) - x * Math.sin(turn)) / cell + 40;
    const i = Math.floor(u), j = Math.floor(v), ease = (t: number) => t * t * t * (t * (6 * t - 15) + 10), a = ease(u - i), b = ease(v - j);
    const row = (at: number) => Chance(i, at, k) * (1 - a) + Chance(i + 1, at, k) * a;
    height += (1 - Math.abs(2 * (row(j) * (1 - b) + row(j + 1) * b) - 1)) * 0.5 * cell;
  }
  return height;
}

/** A floor and two walls, `size` metres each way, seen from inside. The tiles' uvs are Patina's: x (z, y), y (x, z), z (x, y). */
function Corner(size: number, tile: number): Part {
  const h = size / 2;
  const mesh: Part['mesh'] = { positions: [], normals: [], uvs: [], indices: [], faces: [] };
  const wall = (normal: V3, corners: V3[], uv: (p: V3) => [number, number]) => {
    const base = mesh.positions.length / 3;
    for (const p of corners) {
      mesh.positions.push(...p);
      mesh.normals.push(...normal);
      mesh.uvs.push(...uv(p).map((x) => x / tile));
    }
    mesh.faces.push(mesh.indices.length, 6);
    mesh.indices.push(...[0, 1, 2, 0, 2, 3].map((i) => base + i));
  };
  wall([1, 0, 0], [[-h, 0, h], [-h, 0, -h], [-h, size, -h], [-h, size, h]], ([, y, z]) => [z, y]);
  wall([0, 1, 0], [[-h, 0, h], [h, 0, h], [h, 0, -h], [-h, 0, -h]], ([x, , z]) => [x, z]);
  wall([0, 0, 1], [[-h, 0, -h], [h, 0, -h], [h, size, -h], [-h, size, -h]], ([x, y]) => [x, y]);
  return { mesh, contacts: [], distance: 2.3 * size, coarser: 1, tile };
}

/** By kind. `cut`, 0 to 1, is how far into the solid the sliced block's face is. */
export const Parts: Record<string, Record<string, (cut: number) => Part>> = {
  'Parts': {
    'Control box': () => new Solid()
      .box([-0.1, 0, -0.06], [0.1, 0.07, 0.06])
      .box([-0.08, 0.07, -0.045], [0.0, 0.085, 0.045])
      .cylinder([0.05, 0.07, 0.015], 1, 0.028, 0.022)
      .cylinder([0.05, 0.07, -0.035], 1, 0.012, 0.01)
      .box([0.1, 0.02, -0.03], [0.112, 0.05, 0.03])
      .as([{ centre: [0.05, 0.1, 0.015], radius: 0.035 }, { centre: [-0.1, 0.07, 0.05], radius: 0.045, strength: 0.8 }], 0.42),
    'Flanged pipe': () => new Solid()
      .cylinder([-0.11, 0.05, 0], 0, 0.22, 0.03)
      .cylinder([-0.11, 0.05, 0], 0, 0.016, 0.05)
      .cylinder([0.094, 0.05, 0], 0, 0.016, 0.05)
      .cylinder([-0.01, 0.05, 0], 0, 0.02, 0.036)
      .as([{ centre: [0.045, 0.08, 0.01], radius: 0.035 }], 0.4),
    'Grab handle': () => new Solid()
      .box([-0.09, 0, -0.03], [-0.05, 0.012, 0.03])
      .box([0.05, 0, -0.03], [0.09, 0.012, 0.03])
      .cylinder([-0.07, 0.012, 0], 1, 0.062, 0.011)
      .cylinder([0.07, 0.012, 0], 1, 0.062, 0.011)
      .cylinder([-0.09, 0.07, 0], 0, 0.18, 0.014)
      .as([{ centre: [0, 0.075, 0], radius: 0.045 }], 0.34),
    'Plain block': () => new Solid().box([-0.07, 0, -0.05], [0.07, 0.08, 0.05])
      .as([{ centre: [0.05, 0.08, 0.04], radius: 0.05 }], 0.36),
  },
  'Cut from a solid': {
    'Sliced block': (cut) => new Solid().box([-0.075, 0, -0.06], [0.075, 0.09, 0.06 - 0.112 * cut]).as([], 0.4),
    'Block, corner cut off': () => new Solid().cut([-0.075, 0, -0.06], [0.075, 0.1, 0.06], [[[1, 1, 1], 0.09]]).as([], 0.4),
    'Drilled block': () => new Solid().drilled([-0.075, 0, -0.06], [0.075, 0.08, 0.06], 0.015, 0.01, 0.032).as([], 0.4),
    'Broken block': () => new Solid().broken([-0.075, 0, -0.06], [0.075, 0.1, 0.06], (x, z) => 0.05 + 0.14 * (x + 0.075) + 0.6 * Rough(x, z)).as([], 0.4),
    'Ball': () => new Solid().ball([0, 0.06, 0], 0.06).as([], 0.36),
    'Thin slab': () => new Solid().box([-0.11, 0.03, -0.075], [0.11, 0.038, 0.075]).as([], 0.42),
    'Two cut side by side': () => new Solid().box([-0.09, 0, -0.06], [-0.0015, 0.03, 0.06]).box([0.0015, 0, -0.06], [0.09, 0.03, 0.06]).as([], 0.4),
  },
  'Repeating': {
    'Room corner, 0.25 m tiles': () => Corner(1, 0.25),
    'Room corner, 0.5 m tiles': () => Corner(2, 0.5),
    'Room corner, 1 m tiles': () => Corner(4, 1),
  },
  'Larger': {
    'Rock face, 2 m': () => new Solid().broken([-1, 0, -0.7], [1, 1.2, 0.7], (x, z) => 0.6 + 0.14 * (x + 1) - 0.35 * z + Rough(x, z, 0.6)).as([], 5.6, 4),
  },
  'Sheets': {
    'Flat plate': () => new Solid().box([-0.09, 0.03, -0.065], [0.09, 0.033, 0.065]).as([], 0.36),
    'Curved strip': () => new Solid().sheet((t) => [-0.075 * Math.cos(Math.PI * t), 0.005 + 0.075 * Math.sin(Math.PI * t)], 48, -0.045, 0.045, 0.004).as([], 0.36),
    'Folded sheet': () => new Solid().sheet((t) => [0.2 * (t - 0.5) + 0.004 * Math.sin(12 * t), 0.035 + 0.022 * Math.sin(17 * t) * (0.55 + 0.45 * Math.sin(5 * t + 1))], 96, -0.06, 0.06, 0.003)
      .as([{ centre: [0.03, 0.06, 0.02], radius: 0.03 }], 0.36),
  },
};
