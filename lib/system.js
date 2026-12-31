import {expression, isName} from "./expression.js";

const presets = {
  decay: {eq: {x: "-lambda*x"}, params: {lambda: 1}, initial: [1], end: 6},
  harmonic: {eq: {x: "v", v: "-omega^2*x"}, params: {omega: 1}, initial: [1, 0], end: 12.566370614359172},
  pendulum: {eq: {theta: "v", v: "-g/l*sin(theta)"}, params: {g: 9.81, l: 1}, initial: [1.4, 0], end: 6},
  vanderpol: {eq: {x: "y", y: "mu*(1-x^2)*y-x"}, params: {mu: 1}, initial: [2, 0], end: 15},
  "lotka-volterra": {eq: {x: "alpha*x-beta*x*y", y: "delta*x*y-gamma*y"},
    params: {alpha: 1.5, beta: 1, delta: 1, gamma: 3}, initial: [2, 1], end: 10},
  sir: {eq: {S: "-beta*S*I/N", I: "beta*S*I/N-gamma*I", R: "gamma*I"},
    params: {beta: .32, gamma: .1}, initial: [.99, .01, 0], end: 120},
  seir: {eq: {S: "-beta*S*I/N", E: "beta*S*I/N-sigma*E", I: "sigma*E-gamma*I", R: "gamma*I"},
    params: {beta: .4, gamma: .1, sigma: .2}, initial: [.99, .01, 0, 0], end: 150},
  lorenz: {eq: {x: "sigma*(y-x)", y: "x*(rho-z)-y", z: "x*y-beta*z"},
    params: {sigma: 10, rho: 28, beta: 8 / 3}, initial: [1, 1, 1], end: 12}
};

function number(s) {
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) || !Number.isFinite(Number(s)))
    throw Error("Expected a finite number, got “" + s.slice(0, 28) + "”.");
  return Number(s);
}

function vector(s) {
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1).trim();
  return (s.includes(",") ? s.split(",") : s.split(/\s+/)).map(x => number(x.trim()));
}

function pair(s, label) {
  const a = vector(s);
  if (a.length !== 2) throw Error(label + " needs two numbers.");
  return a;
}

export function parseSystem(source) {
  const equations = new Map(), params = Object.create(null), settings = new Map(), starts = new Map();
  const guesses = [], trajectories = [];
  function parameter(name, value) {
    if (!isName(name) || Object.hasOwn(params, name)) throw Error("Invalid or repeated parameter “" + name + "”.");
    params[name] = number(value);
  }
  for (const raw of source.split(/\r\n?|\n/)) {
    const s = raw.split("#")[0].trim();
    if (!s) continue;
    const pos = s.indexOf("=");
    const bare = pos < 0 && Object.hasOwn(presets, s);
    if (!bare && pos <= 0) throw Error("Expected an equation or option, got “" + s.slice(0, 40) + "”.");
    const key = bare ? "preset" : s.slice(0, pos).trim();
    const value = bare ? s : s.slice(pos + 1).trim();
    const keyCompact = key.replace(/\s+/g, "");
    const derivative = /^d([A-Za-z]\w*)\/dt$/.exec(keyCompact) || /^([A-Za-z]\w*)'$/.exec(keyCompact);
    const start = /^([A-Za-z]\w*)\(([^)]+)\)$/.exec(keyCompact);
    if (derivative) {
      const name = derivative[1];
      if (!isName(name) || equations.has(name)) throw Error("Invalid or repeated state “" + name + "”.");
      equations.set(name, value);
    } else if (start) {
      if (starts.has(start[1])) throw Error("Repeated initial condition.");
      starts.set(start[1], [start[2], number(value)]);
    } else if (key === "guess" || key === "trajectory") {
      const list = key === "guess" ? guesses : trajectories;
      if (list.length >= 6) throw Error("At most six " + key + " entries.");
      list.push(pair(value, key));
    } else if (key === "params") {
      for (const part of value.split(",")) {
        const pieces = part.split("=");
        if (pieces.length !== 2) throw Error("Use params = a=1, b=2.");
        parameter(pieces[0].trim(), pieces[1].trim());
      }
    } else if (["preset", "initial", "interval", "t", "method", "step", "maxStep", "maxSteps", "rtol", "atol", "xrange", "yrange"].includes(key)) {
      const id = key === "t" ? "interval" : key;
      if (settings.has(id)) throw Error("Duplicate option “" + id + "”.");
      settings.set(id, value);
    } else parameter(key.replace(/^param\s+/, ""), value);
  }

  const preset = settings.get("preset");
  if (preset !== undefined && !Object.hasOwn(presets, preset)) throw Error("Unknown ODE preset.");
  const model = preset ? presets[preset] : null;
  if (model && equations.size) throw Error("Choose a preset or write custom equations.");
  if (model) {
    for (const [name, rhs] of Object.entries(model.eq)) equations.set(name, rhs);
    for (const key of Object.keys(params)) {
      if (!Object.hasOwn(model.params, key) && !(key === "N" && ["sir", "seir"].includes(preset)))
        throw Error("Unknown parameter “" + key + "” for " + preset + ".");
    }
    for (const [key, v] of Object.entries(model.params)) params[key] ??= v;
  }
  const names = [...equations.keys()];
  if (!names.length || names.length > 8) throw Error("Supply 1–8 first-order equations.");
  if (names.some(name => Object.hasOwn(params, name))) throw Error("A state and a parameter share a name.");
  const interval = settings.has("interval") ? pair(settings.get("interval"), "Interval") : [0, model?.end ?? 10];
  if (interval[0] === interval[1]) throw Error("Time endpoints must differ.");
  let initial = model?.initial.slice() ?? [];
  if (settings.has("initial")) {
    if (starts.size) throw Error("Use either initial or individual conditions.");
    initial = vector(settings.get("initial"));
  }
  for (const [name, [time, value]] of starts) {
    if (!names.includes(name)) throw Error("Unknown initial state “" + name + "”.");
    if (time !== "t0" && number(time) !== interval[0]) throw Error("Initial time must match the interval start.");
    initial[names.indexOf(name)] = value;
  }
  if (initial.length !== names.length || names.some((_, i) => !Number.isFinite(initial[i])))
    throw Error("Supply one initial value per state in equation order.");
  if (preset === "sir" || preset === "seir") {
    const population = initial.reduce((a, b) => a + b, 0);
    if (!(population > 0) || !Number.isFinite(population) || initial.some(x => x < 0) ||
        (params.N !== undefined && Math.abs(params.N - population) > population * 1e-12))
      throw Error("Initial compartments must be nonnegative and sum to a positive N.");
    params.N = population;
  }
  if (preset === "pendulum" && params.l <= 0) throw Error("Pendulum length must be positive.");
  const options = {method: (settings.get("method") ?? "rk45").toLowerCase()};
  for (const name of ["rtol", "atol", "step", "maxStep", "maxSteps"]) {
    if (settings.has(name)) options[name] = number(settings.get(name));
  }
  const ranges = ["xrange", "yrange"].map(name => {
    if (!settings.has(name)) return null;
    const limits = pair(settings.get(name), name);
    if (!(limits[0] < limits[1]) || !Number.isFinite(limits[1] - limits[0])) throw Error("Invalid " + name + ".");
    return limits;
  });
  const expressions = [...equations.values()].map(s => expression(s, names, params));
  const autonomous = !expressions.some(e => e.timeDependent);
  if ((names.length !== 2 || !autonomous) && (trajectories.length || guesses.length || ranges.some(Boolean)))
    throw Error("Phase options require an autonomous system with two states.");
  function rhs(t, state) {
    const out = Array(expressions.length);
    for (let i = 0; i < expressions.length; i++) out[i] = expressions[i].calculate(t, state);
    return out;
  }
  return {preset, names, params, initial, interval, options, trajectories, guesses, ranges, rhs, autonomous};
}
