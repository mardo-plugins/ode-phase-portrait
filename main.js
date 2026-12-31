import {parseSystem} from "./lib/system.js";
import {solve} from "./lib/integrate.js";
import {phaseData, phasePortrait, timeSeries} from "./lib/charts.js";
import {escape, num} from "./lib/figure.js";
import {stats, studio, table} from "./lib/studio.js";

function eigenvalue([a, b]) {
  return num(a) + (b ? (b > 0 ? " + " : " − ") + num(Math.abs(b)) + "i" : "");
}

export function analyze({source}, action, check) {
  const system = parseSystem(source);
  const {names, preset, params, interval, options} = system;
  const planar = names.length === 2 && system.autonomous;
  const solution = solve(system, check);
  check?.();
  if (action === "series") return {svg: timeSeries(system, solution)};
  if (action === "field" && !planar) throw Error("A phase portrait requires two autonomous state variables.");
  const phase = planar ? phaseData(system, solution, check) : null;
  if (action === "field") return {svg: phasePortrait(system, phase, check)};
  if (action === "copy") {
    return {data: {preset, names, params, interval, options, ...solution,
      equilibria: phase?.points, bounds: phase?.bounds, warnings: phase?.warnings}};
  }

  const {steps, rejected, evaluations, checks, states} = solution;
  const entries = [["Solver", solution.method.toUpperCase()], ["Accepted", steps], ["Rejected", rejected], ["Evaluations", evaluations]];
  if (checks.invariant) {
    const {label, baseline, drift} = checks.invariant;
    entries.push(["Initial " + label, baseline], ["Max. " + label + " drift", drift]);
  }
  if (checks.maxAnalyticError !== undefined) entries.push(["Max. analytic error", checks.maxAnalyticError]);
  let html = stats(entries);
  if (phase) {
    html += phasePortrait(system, phase, check);
    if (!phase.points.length) html += "<p>No isolated equilibrium found in view. Try a different guess or range.</p>";
    phase.points.forEach(({point, J, type, subtype, trace, determinant, eigenvalues}, i) => {
      const label = subtype ? type.split(" ")[0] + " " + subtype : type;
      html += '<h3>E' + (i + 1) + ' · ' + escape(label) + ' at (' + point.map(v => num(v)).join(", ") + ')</h3>' +
        stats([["Trace", trace], ["Determinant", determinant], ["λ₁", eigenvalue(eigenvalues[0])], ["λ₂", eigenvalue(eigenvalues[1])]]) +
        table("Jacobian", J);
    });
    html += "<small>Local linear classification. A center in the linearization does not establish nonlinear stability.</small>";
    for (const warning of phase.warnings) html += "<p>" + escape(warning) + "</p>";
  }
  check?.();
  html += timeSeries(system, solution) +
    table("Endpoint values", names.map((name, i) => [name, states[0][i], states[steps][i]]),
      ["State", "t = " + num(interval[0]), "t = " + num(interval[1])]);
  if (!planar) html += "<p>For a phase portrait, use two equations with no explicit time dependence.</p>";
  return {html};
}

export function onLoad(context) {
  return studio(context, {name: "Phase Portrait", prefix: "phase", actions: ["solve", "copy", "series", "field"],
    languages: ["ode", "phase", "dynamics"], analyze});
}
