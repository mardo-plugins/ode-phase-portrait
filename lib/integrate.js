import {sin, cos} from "./trig.js";

// Dormand–Prince 5(4). The seventh stage supplies the first derivative of the
// next accepted step. Estimate the local error before rounding the new state.
const times45 = [0, 1/5, 3/10, 4/5, 8/9, 1, 1];
const rows45 = [
  [], [1/5], [3/40, 9/40], [44/45, -56/15, 32/9],
  [19372/6561, -25360/2187, 64448/6561, -212/729],
  [9017/3168, -355/33, 46732/5247, 49/176, -5103/18656],
  [35/384, 0, 500/1113, 125/192, -2187/6784, 11/84]
];
const error45 = [71/57600, 0, -71/16695, 71/1920, -17253/339200, 22/525, -1/40];
const rows4 = [[], [.5], [0, .5], [0, 0, 1]];
const times4 = [0, .5, .5, 1];
const weights4 = [1/6, 1/3, 1/3, 1/6];

function combination(k, weights, j) {
  let sum = 0;
  for (let i = 0; i < weights.length; i++) sum += weights[i] * k[i][j];
  return sum;
}

function advance(y, k, h, weights) {
  const result = Array(y.length);
  for (let j = 0; j < y.length; j++) result[j] = y[j] + h * combination(k, weights, j);
  return result;
}

// A failed intermediate stage can be a bad trial size on a perfectly finite
// solution. Only these failures are retryable, never user or time-budget errors.
class StageError extends Error {}

function validate(y) {
  for (const x of y) {
    if (!Number.isFinite(x)) throw new StageError("Non-finite state. Check the equation domain or possible blow-up.");
    if (Math.abs(x) > 1e12) throw new StageError("Possible blow-up. A state exceeded 10¹² in magnitude.");
  }
}

export function integrate(rhs, initial, interval, options = {}) {
  if (!Array.isArray(interval) || interval.length !== 2) throw Error("Expected two distinct finite time endpoints.");
  const [start, end] = interval;
  const span = Math.abs(end - start), direction = Math.sign(end - start);
  const {method = "rk45", rtol = 1e-9, atol = 1e-11, maxSteps = 10000, check} = options;
  if (!Number.isFinite(span) || !span || !Number.isFinite(start) || !Number.isFinite(end))
    throw Error("Expected two distinct finite time endpoints.");
  if (!Array.isArray(initial) || !initial.length || initial.length > 8) throw Error("Expected 1–8 initial values.");
  validate(initial);
  if (method !== "rk4" && method !== "rk45") throw Error("Use rk4 or rk45.");
  const adaptive = method === "rk45";
  const step = options.step ?? (adaptive ? span / 100 : Math.min(.01, span / 100));
  const maxStep = options.maxStep ?? (adaptive ? span / 64 : step);
  if (![rtol, atol, step, maxStep].every(v => Number.isFinite(v) && v > 0))
    throw Error("Step sizes and tolerances must be finite and positive.");
  if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 50000)
    throw Error("maxSteps must be between 1 and 50000.");
  const rows = adaptive ? rows45 : rows4, c = adaptive ? times45 : times4;
  const times = [start], states = [initial.slice()], k = Array(rows.length);
  let t = start, y = states[0], size = Math.min(step, maxStep);
  let attempts = 0, rejected = 0, consecutive = 0, evaluations = 0;
  function derivative(time, state) {
    validate(state);
    const d = rhs(time, state);
    evaluations++;
    if (!Array.isArray(d) || d.length !== initial.length || !initial.every((_, j) => Number.isFinite(d[j])))
      throw new StageError("Non-finite or invalid derivative at t = " + time.toPrecision(6) + ". Check the equation domain.");
    return d;
  }
  while (t !== end) {
    if (!(attempts % 8)) check?.();
    if (++attempts > maxSteps) throw Error("Step limit reached. Check for stiffness, blow-up or an overly small step.");
    // Anchor a fixed grid to t0 so rounded additions cannot create a spurious
    // final RK4 step. Both methods clip their last step to the exact endpoint.
    const elapsed = attempts * size;
    const final = adaptive ? Math.abs(end - t) <= size * (1 + 8 * Number.EPSILON)
      : elapsed >= span * (1 - 4 * Number.EPSILON);
    const nextTime = final ? end : adaptive ? t + direction * size : start + direction * elapsed;
    const h = nextTime - t;
    if (nextTime === t || !(Math.abs(h) > 0))
      throw Error("Step underflow. Possible stiffness or blow-up.");
    if (!k[0]) k[0] = derivative(t, y);
    let candidate;
    try {
      for (let i = 1; i < rows.length; i++) {
        candidate = advance(y, k, h, rows[i]);
        k[i] = derivative(c[i] === 1 ? nextTime : t + c[i] * h, candidate);
      }
    } catch (error) {
      if (!adaptive || !(error instanceof StageError) || ++consecutive > 20) throw error;
      rejected++;
      size = Math.abs(h) * .2;
      continue;
    }
    let error = 0;
    if (adaptive) {
      for (let j = 0; j < y.length; j++) {
        const scale = atol + rtol * Math.max(Math.abs(y[j]), Math.abs(candidate[j]));
        const scaled = h * combination(k, error45, j) / scale;
        error += scaled * scaled;
      }
      error = Math.sqrt(error / y.length);
      if (!Number.isFinite(error)) throw Error("Non-finite error estimate. Check tolerances or possible blow-up.");
      const factor = error ? Math.min(5, Math.max(.2, .9 * error ** (-.2))) : 5;
      size = Math.min(maxStep, Math.abs(h) * (consecutive ? Math.min(1, factor) : factor));
      if (error > 1) {
        rejected++;
        if (++consecutive > 20) throw Error("Repeated RK45 rejection. Possible stiffness or blow-up.");
        continue;
      }
    } else {
      candidate = advance(y, k, h, weights4);
      validate(candidate);
    }
    k[0] = adaptive ? k[6] : null;
    consecutive = 0;
    t = nextTime;
    y = candidate;
    times.push(t);
    states.push(y);
    if (options.stop?.(t, y)) break;
  }
  return {method, times, states, steps: times.length - 1, rejected, attempts, evaluations};
}

export function diagnostics(system, solution) {
  const {preset, params: p, initial} = system;
  const {times, states} = solution;
  const checks = {};
  let invariant, label, exact;
  if (preset === "harmonic") {
    label = "energy";
    invariant = ([x, v]) => .5 * (v * v + (p.omega * x) ** 2);
    exact = t => {
      const w = p.omega, c = cos(w * t), s = sin(w * t);
      return [initial[0] * c + initial[1] * (w ? s / w : t), initial[1] * c - w * initial[0] * s];
    };
  } else if (preset === "decay") exact = t => [initial[0] && initial[0] * Math.exp(-p.lambda * t)];
  else if (preset === "pendulum") {
    label = "energy";
    invariant = ([x, v]) => .5 * (p.l * v) ** 2 + p.g * p.l * (1 - cos(x));
  } else if (preset === "sir" || preset === "seir") {
    label = "population";
    invariant = y => y.reduce((a, b) => a + b, 0);
  } else if (preset === "lotka-volterra" && states.every(([x, y]) => x > 0 && y > 0)) {
    label = "first integral";
    invariant = ([x, y]) => p.delta * x - p.gamma * Math.log(x) + p.beta * y - p.alpha * Math.log(y);
  }
  if (invariant) {
    const baseline = invariant(initial);
    let drift = 0;
    for (const y of states) drift = Math.max(drift, Math.abs(invariant(y) - baseline));
    checks.invariant = {label, baseline, drift};
  }
  if (exact) {
    let maximum = 0;
    for (let i = 0; i < times.length; i++) {
      const expected = exact(times[i] - times[0]);
      for (let j = 0; j < initial.length; j++) maximum = Math.max(maximum, Math.abs(expected[j] - states[i][j]));
    }
    checks.maxAnalyticError = maximum;
  }
  return checks;
}

export function solve(system, check) {
  const result = integrate(system.rhs, system.initial, system.interval, {...system.options, check});
  result.checks = diagnostics(system, result);
  return result;
}
