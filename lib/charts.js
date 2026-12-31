import {arrow, circle, colors, figure, ink, line, num, px, text} from "./figure.js";
import {integrate} from "./integrate.js";
import {equilibria} from "./stability.js";

const left = 89, right = 723, top = 124, bottom = 394;
const width = right - left, height = bottom - top;

function extent(rows, j) {
  let lo = Infinity, hi = -Infinity;
  for (const row of rows) {
    const values = j === undefined ? row : [row[j]];
    for (const x of values) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
  }
  const pad = (hi - lo) * .12 || Math.max(1, Math.abs(lo) * .2);
  return [lo - pad, hi + pad];
}

function ticks(a, b, target) {
  const step = Math.abs(b - a) / target;
  const power = 10 ** Math.floor(Math.log10(step));
  const unit = [1, 2, 2.5, 5, 10].find(x => x * power >= .75 * step) * power;
  if (!(unit > 0 && Number.isFinite(unit))) return [a, b];
  const start = Math.ceil(Math.min(a, b) / unit);
  const values = [];
  for (let i = 0; i < target * 2; i++) {
    const value = (start + i) * unit;
    if (value > Math.max(a, b)) break;
    if (value !== values[values.length - 1]) values.push(value);
  }
  return values;
}

function axes(bounds, xlabel, ylabel) {
  const [[a, b], [c, d]] = bounds;
  const x = value => left + (value - a) / (b - a) * width;
  const y = value => bottom - (value - c) / (d - c) * height;
  // Direction vectors only need the relative axis scales. Keep both finite
  // even when a range is too narrow to form its reciprocal.
  const span = Math.min(Math.abs(b - a), Math.abs(d - c));
  const sx = width * (span / (b - a)), sy = height * (span / (d - c));
  let out = "";
  for (const t of ticks(a, b, 7)) {
    const u = x(t);
    out += line(u, top, u, bottom, t === 0 ? "#99acba" : undefined) +
      text(u, bottom + 21, num(t, 5), "middle", 12);
  }
  for (const t of ticks(c, d, 6)) {
    const v = y(t), label = num(t, 4);
    out += line(left, v, right, v, t === 0 ? "#99acba" : undefined) +
      text(left - 9, v + 4, label.length > 7 ? t.toExponential(1) : label, "end", 12);
  }
  out += text((left + right) / 2, 450, xlabel, "middle", 14, ink, 600) +
    '<g transform="translate(18 259) rotate(-90)">' + text(0, 0, ylabel, "middle", 14, ink, 600) + '</g>';
  return {out, x, y, sx, sy};
}

// Keep both ends and bucket extrema, in temporal order, when drawing long traces.
function samples(values, component) {
  const n = values.length;
  if (n <= 1400) return Array.from({length: n}, (_, i) => i);
  const step = Math.ceil(n / 660), indices = [0];
  for (let i = 1; i < n - 1; i += step) {
    let low = i, high = i;
    for (let j = i + 1; j < Math.min(n - 1, i + step); j++) {
      if (values[j][component] < values[low][component]) low = j;
      if (values[j][component] > values[high][component]) high = j;
    }
    indices.push(Math.min(low, high));
    if (low !== high) indices.push(Math.max(low, high));
  }
  indices.push(n - 1);
  return indices;
}

export function timeSeries(system, solution) {
  const {states, times, method, steps, rejected} = solution;
  const {names, interval} = system;
  let {out, x, y} = axes([interval, extent(states)], "Time  t", "State");
  names.forEach((name, j) => {
    const u = left + (j % 4) * 162, v = names.length > 4 ? 90 + Math.floor(j / 4) * 20 : 101;
    const color = colors[j];
    out += line(u, v, u + 18, v, color, 3) + text(u + 25, v + 4, name, "start", 12, ink, 600);
    let path = "";
    for (const i of samples(states, j))
      path += (i ? "L" : "M") + px(x(times[i])) + " " + px(y(states[i][j]));
    out += '<path d="' + path + '" stroke="' + color + '" stroke-width="2.2" stroke-linejoin="round" fill="none"/>' +
      circle(right, y(states[states.length - 1][j]), 4, color);
  });
  const namesByPreset = {sir: "SIR", seir: "SEIR", vanderpol: "Van der Pol", "lotka-volterra": "Lotka–Volterra"};
  const title = namesByPreset[system.preset] ?? (system.preset
    ? system.preset[0].toUpperCase() + system.preset.slice(1) : "Custom system");
  return figure("State evolution", title + "  /  " + steps +
    " accepted steps  /  " + rejected + " rejected", method.toUpperCase(), out);
}

export function phaseData(system, solution, check) {
  if (system.names.length !== 2 || !system.autonomous)
    throw Error("Phase portraits need two states and time-independent equations.");
  const bounds = system.ranges.map((range, j) => range ?? extent(solution.states, j));
  const warnings = [];
  const points = equilibria(system, bounds, check, warnings);
  const at = (j, f) => bounds[j][0] + (bounds[j][1] - bounds[j][0]) * f;
  const seeds = system.trajectories.length ? system.trajectories :
    [[at(0, .28), at(1, .56)], [at(0, .76), at(1, .72)]];
  const trajectories = [solution.states];
  for (const seed of seeds) {
    check?.();
    try {
      const path = integrate(system.rhs, seed, system.interval, {
        ...system.options, check, maxSteps: Math.min(4000, system.options.maxSteps ?? 4000),
        stop: (_, p) => p.some((x, j) => x < at(j, -.2) || x > at(j, 1.2))
      });
      trajectories.push(path.states);
    } catch (error) {
      if (error.message.includes("editor time limit")) throw error;
      warnings.push("Extra trajectory from " + seed.join(", ") + " skipped. " + error.message);
    }
  }
  return {bounds, points, trajectories, warnings};
}

function field(system, bounds, sx, sy, check) {
  const [[a, b], [c, d]] = bounds;
  const sample = (i, j) => system.rhs(0, [a + i * (b - a), d - j * (d - c)]);
  let out = "";
  for (let j = .5; j < 11; j++) {
    for (let i = .5; i < 24; i++) {
      const [u, v] = sample(i / 24, j / 11);
      const scale = Math.max(Math.abs(u), Math.abs(v));
      if (!scale || !Number.isFinite(scale)) continue;
      const dx = (u / scale) * sx, dy = -(v / scale) * sy;
      const length = Math.hypot(dx, dy);
      if (!length) continue;
      const x = left + i * width / 24, y = top + j * height / 11;
      const h = 6.8 * (dx / length), k = 6.8 * (dy / length);
      out += line(x - h, y - k, x + h, y + k, "#95aab7", 1.15) +
        arrow(x + h, y + k, h, k, "#869fad", 4.6);
    }
  }

  // Marching squares for each component. Use a center sample to resolve
  // the two possible connections in a cell with four crossings.
  const nx = 40, ny = 24;
  const nodes = Array.from({length: ny + 1}, (_, j) =>
    Array.from({length: nx + 1}, (_, i) => sample(i / nx, j / ny)));
  const paths = ["", ""], xs = [0, 1, 1, 0], ys = [0, 0, 1, 1];
  for (let j = 0; j < ny; j++) {
    check?.();
    for (let i = 0; i < nx; i++) {
      const corners = [nodes[j][i], nodes[j][i + 1], nodes[j + 1][i + 1], nodes[j + 1][i]];
      for (let k = 0; k < 2; k++) {
        if (corners.some(p => !Number.isFinite(p[k]))) continue;
        const hits = [];
        for (let h = 0; h < 4; h++) {
          const next = (h + 1) % 4;
          const start = corners[h][k], end = corners[next][k];
          if ((start < 0) === (end < 0)) continue;
          const t = start / (start - end);
          const x = i + xs[h] + t * (xs[next] - xs[h]);
          const y = j + ys[h] + t * (ys[next] - ys[h]);
          hits.push(px(left + width * x / nx) + " " + px(top + height * y / ny));
        }
        if (hits.length === 4 && (sample((i + .5) / nx, (j + .5) / ny)[k] < 0) !== (corners[0][k] < 0))
          hits.push(hits.shift());
        for (let n = 0; n < hits.length; n += 2) paths[k] += "M" + hits[n] + "L" + hits[n + 1];
      }
    }
  }
  paths.forEach((path, i) => {
    if (path) out += '<path d="' + path + '" stroke="' + colors[i + 1] + '" fill="none" stroke-width="1.8" stroke-dasharray="4 2"/>';
  });
  return out;
}

function curve(states, x, y, color, primary) {
  const stride = Math.max(1, Math.ceil(states.length / 2000));
  let path = "", total = 0;
  const coords = [];
  for (let i = 0; ; i = Math.min(i + stride, states.length - 1)) {
    const [a, b] = states[i], u = x(a), v = y(b);
    if (i) {
      const [p, q] = coords[coords.length - 1];
      total += Math.hypot(p - u, q - v);
    }
    coords.push([u, v, total]);
    path += (i ? "L" : "M") + px(u) + " " + px(v);
    if (i === states.length - 1) break;
  }
  let out = '<path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="' +
    (primary ? 2.8 : 1.9) + '" stroke-linejoin="round"/>' + circle(coords[0][0], coords[0][1], 4.4, color);
  if (total > 12) {
    for (const f of [.21, .63]) {
      const i = coords.findIndex(p => p[2] >= f * total);
      if (i < 1) continue;
      const [a, b] = coords[i], [p, q] = coords[i - 1];
      out += arrow(a, b, a - p, b - q, color, 10);
    }
  }
  return out;
}

export function phasePortrait(system, phase, check) {
  const {bounds, points, trajectories} = phase;
  const [first, second] = system.names;
  let {out, x, y, sx, sy} = axes(bounds, first, second);
  out += '<defs><clipPath id="phaseBox"><rect x="89" y="124" width="634" height="270"/></clipPath></defs>';
  out += line(90, 101, 112, 101, colors[0], 3) + text(120, 105, "Initial orbit", "start", 13, ink);
  system.names.forEach((name, j) => {
    const u = 250 + 244 * j;
    out += line(u, 101, u + 24, 101, colors[j + 1], 2, 'stroke-dasharray="4 2"') + text(u + 31, 105, "d" + name + "/dt = 0");
  });
  out += '<g clip-path="url(#phaseBox)">' + field(system, bounds, sx, sy, check);
  for (let i = trajectories.length - 1; i >= 0; i--) {
    check?.();
    out += curve(trajectories[i], x, y, i ? colors[2 + i] : colors[0], !i);
  }
  out += '</g>';
  points.forEach(({point, type, subtype}, i) => {
    const u = x(point[0]), v = y(point[1]);
    const rightSide = u > right - 154;
    const label = points.length > 3 ? "E" + (i + 1) : subtype ? type.split(" ")[0] + " " + subtype : type;
    const length = Math.max(30, label.length * 7.5 + 14), tx = rightSide ? u - 10 - length : u + 10;
    const ty = v < top + 30 ? v + 6 : v - 25;
    out += circle(u, v, 6, ink, subtype ? type + " · " + subtype : type) + '<rect x="' + px(tx) + '" y="' + px(ty) +
      '" rx="4" width="' + length + '" height="21" fill="#ffffff" fill-opacity=".93"/>' +
      text(tx + length / 2, ty + 15, label, "middle", 12, ink, 700);
  });
  return figure("Phase portrait", "Normalized directions  /  " + trajectories.length +
    (trajectories.length === 1 ? " trajectory" : " trajectories") + "  /  " +
    points.length + (points.length === 1 ? " equilibrium" : " equilibria") + " in view", "STATE SPACE", out);
}
