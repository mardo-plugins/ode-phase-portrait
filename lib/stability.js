function field(rhs, point) {
  const value = rhs(0, point);
  if (value.length !== point.length || !value.every(Number.isFinite)) throw Error("Non-finite field near equilibrium.");
  return value;
}

export function jacobian(rhs, point) {
  const J = point.map(() => Array(point.length));
  for (let j = 0; j < point.length; j++) {
    const h = 6.055454452393343e-6 * Math.max(1, Math.abs(point[j]));
    function slopes(step) {
      const plus = point.slice(), minus = point.slice();
      plus[j] += step;
      minus[j] -= step;
      const a = field(rhs, plus), b = field(rhs, minus);
      return a.map((v, i) => (v - b[i]) / (plus[j] - minus[j]));
    }
    // Cancel the O(h²) term. At a cubic fixed point that term alone can
    // otherwise turn an exactly zero Jacobian into a spurious node.
    const coarse = slopes(h), fine = slopes(h / 2);
    for (let i = 0; i < J.length; i++) {
      const correction = (fine[i] - coarse[i]) / 3;
      const value = fine[i] + correction;
      if (!Number.isFinite(value)) throw Error("Non-finite field derivative near equilibrium.");
      J[i][j] = Math.abs(value) <= 1e-8 * Math.abs(correction) ? 0 : value;
    }
  }
  return J;
}

// Eigenvalues are returned as [real, imaginary]. Products recover the small
// real root without subtracting two nearly equal large numbers.
export function classify(J, relativeTolerance = 0) {
  if (!Array.isArray(J) || J.length !== 2 || J.some(row => !Array.isArray(row) || row.length !== 2 || !row.every(Number.isFinite)))
    throw Error("Stability classification requires a finite 2 × 2 Jacobian.");
  if (!Number.isFinite(relativeTolerance) || relativeTolerance < 0) throw Error("Invalid classification tolerance.");
  const [[a, b], [c, d]] = J;
  const trace = a + d, determinant = a * d - b * c;
  const discriminant = (a - d) ** 2 + 4 * (b * c);
  if (![trace, determinant, discriminant].every(Number.isFinite))
    throw Error("Jacobian overflow. Rescale the equations.");
  // For very slow dynamics the determinant can round to zero even when
  // neither eigenvalue is zero. Classify in units of the local rate.
  const coupling = Math.sqrt(Math.abs(b)) * Math.sqrt(Math.abs(c));
  const rate = Math.max(Math.abs(a), coupling, Math.abs(d));
  const unit = rate && rate < 1e-140 ? rate : 1;
  const scale = rate / unit, tr = trace / unit;
  const bc = unit === 1 ? b * c : Math.sign(b) * Math.sign(c) * (coupling / unit) ** 2;
  const ad = (a / unit) * (d / unit), det = ad - bc;
  const disc = unit === 1 ? discriminant : ((a - d) / unit) ** 2 + 4 * bc;
  const tol = relativeTolerance * scale;
  const detTol = relativeTolerance * Math.abs(ad) + relativeTolerance * Math.abs(bc);
  const repeated = Math.abs(disc) <= tol * scale;
  const complex = !repeated && disc < 0;
  let type, eigenvalues;
  if (complex) {
    const im = unit * Math.sqrt(-disc) / 2;
    eigenvalues = [[trace / 2, im], [trace / 2, -im]];
  } else {
    const root = repeated ? 0 : Math.sqrt(disc);
    const large = (tr + (tr < 0 ? -root : root)) / 2;
    eigenvalues = [[unit * large, 0], [repeated || !large ? trace / 2 : unit * (det / large), 0]];
  }
  if (Math.abs(det) <= detTol) type = "Non-hyperbolic";
  else if (det < 0) type = "Saddle Point";
  else if (complex && Math.abs(tr) <= tol) type = "Center";
  else if (complex) type = trace < 0 ? "Stable Spiral" : "Unstable Spiral";
  else type = trace < 0 ? "Stable Node" : "Unstable Node";
  const result = {trace, determinant, discriminant, eigenvalues, type};
  if (repeated && det > detTol) {
    const scalar = Math.max(Math.abs(b), Math.abs(c), Math.abs(a - d)) <= tol * unit;
    result.subtype = scalar ? "Star Node" : "Improper Node";
  }
  return result;
}

function linearSolve(J, f) {
  const n = f.length, rows = J.map((row, i) => [...row, f[i]]);
  for (let j = 0; j < n; j++) {
    let pivot = j;
    for (let i = j + 1; i < n; i++)
      if (Math.abs(rows[i][j]) > Math.abs(rows[pivot][j])) pivot = i;
    [rows[j], rows[pivot]] = [rows[pivot], rows[j]];
    if (!rows[j][j]) return null;
    for (let i = j + 1; i < n; i++) {
      const r = rows[i][j] / rows[j][j];
      for (let k = j + 1; k <= n; k++) rows[i][k] -= r * rows[j][k];
    }
  }
  const x = Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let value = rows[i][n];
    for (let j = i + 1; j < n; j++) value -= rows[i][j] * x[j];
    x[i] = value / rows[i][i];
  }
  return x;
}

function maxAbs(v) {
  return Math.max(...v.map(Math.abs));
}

export function equilibrium(rhs, guess, {tolerance = 1e-10, maxIterations = 35, check} = {}) {
  let point = guess.slice();
  for (let i = 0; i <= maxIterations; i++) {
    check?.();
    const residual = field(rhs, point), error = maxAbs(residual);
    const J = jacobian(rhs, point);
    const delta = linearSolve(J, residual);
    const close = delta && error <= tolerance && maxAbs(delta) <= tolerance * (1 + maxAbs(point));
    // Give even a very small initial residual a Newton step. Otherwise every
    // seed in a sufficiently narrow viewport can be misreported as a root.
    if (close && !i && error && maxIterations > 0) {
      const trial = point.map((x, j) => x - delta[j]);
      if (maxAbs(rhs(0, trial)) < error) {
        point = trial;
        continue;
      }
    }
    if (!error || close) {
      // The finite-difference Jacobian has a noise floor near regime boundaries.
      return {point, residual: error, iterations: i, J, ...(point.length === 2 ? classify(J, 1e-10) : {})};
    }
    if (!delta || i === maxIterations) return null;
    let accepted = false;
    for (let weight = 1; weight >= 1/1024; weight /= 2) {
      const trial = point.map((x, j) => x - weight * delta[j]);
      if (trial.every(Number.isFinite) && maxAbs(rhs(0, trial)) < error) {
        point = trial;
        accepted = true;
        break;
      }
    }
    if (!accepted) return null;
  }
  return null;
}

export function equilibria(system, bounds, check, warnings = []) {
  const [[x0, x1], [y0, y1]] = bounds;
  const seeds = [...system.guesses, [0, 0]];
  for (const a of [.15, .5, .85])
    for (const b of [.15, .5, .85]) seeds.push([x0 + a * (x1 - x0), y0 + b * (y1 - y0)]);
  const points = [];
  for (const seed of seeds) {
    let result;
    try {
      result = equilibrium(system.rhs, seed, {check});
    } catch (error) {
      if (!error.message.startsWith("Non-finite field")) throw error;
      continue;
    }
    if (!result) continue;
    const [x, y] = result.point;
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    const duplicate = points.findIndex(p => Math.abs(p.point[0] - x) <= 1e-7 * (x1 - x0) &&
      Math.abs(p.point[1] - y) <= 1e-7 * (y1 - y0));
    if (duplicate < 0) points.push(result);
    else if (result.residual < points[duplicate].residual) points[duplicate] = result;
  }
  // Distinct isolated roots can coincide with all the grid seeds. Check the
  // local derivatives as well before suppressing a stationary field's markers.
  if (points.length && points.every(p => p.iterations === 0 && p.J.every(row => row.every(v => v === 0))) &&
      seeds.every(p => system.rhs(0, p).every(x => x === 0))) {
    warnings.push("The field vanishes at every search seed. No isolated equilibria are marked.");
    return [];
  }
  return points;
}
