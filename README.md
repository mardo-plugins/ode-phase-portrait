# Phase Portrait

Solve one to eight coupled first-order equations in Markdown. Inspect trajectories, conservation drift and local stability in Mardo 1.2.8+.

```sh
mardo plugin install mardo.ode-phase-portrait
```

For a local checkout, run `mardo plugin install ./ode-phase-portrait` from its parent directory. In a `.md` or `.markdown` file, put the cursor inside an `ode`, `phase` or `dynamics` block and choose **Phase Portrait — Solve block** in the Command Palette (⇧⌘K). Escape closes the report.

```phase
preset = vanderpol
mu = 1
initial = [2, 0]
interval = [0, 15]
```

![Van der Pol limit cycle, two auxiliary trajectories, nullclines and the unstable spiral](screenshots/phase.png)

## Define a system

```ode
param omega = 2
dx/dt = v
dv/dt = -omega^2*x
x(0) = 1
v(0) = 0
interval = [0, 8]
method = rk45
rtol = 1e-9
atol = 1e-11
```

Equations set the state order for `initial`. Alternatively, use individual conditions at the start time as above. Use `params = a=1, b=2` for several parameters. Names are case-sensitive. `t` is time, `pi` and `e` are constants, and `#` begins a comment.

The recursive-descent parser accepts decimal and scientific numbers, parentheses, explicit `+ - * /` and right-associative `^`. Powers bind before a leading minus. Functions are `sin cos tan asin acos atan sinh cosh tanh exp log sqrt abs sign min max pow atan2`. Angles use radians. Each expression is limited to 256 tokens and 48 nesting levels.

## Presets

Use a preset name alone or `preset = name`. Override its parameters on separate lines.

| Preset | State order | Parameters | Report check |
| --- | --- | --- | --- |
| `harmonic` | x, v | omega | Energy and exact solution |
| `pendulum` | theta, v | g, l | Energy per unit mass |
| `vanderpol` | x, y | mu | Local stability |
| `lotka-volterra` | x, y | alpha, beta, delta, gamma | First integral for positive states |
| `sir` | S, I, R | beta, gamma | Total population |
| `seir` | S, E, I, R | beta, sigma, gamma | Total population |
| `lorenz` | x, y, z | sigma, rho, beta | Time series |
| `decay` | x | lambda | Exact exponential |

SIR and SEIR infer `N` from the initial compartment sum. Checks report the maximum absolute discrepancy over accepted steps.

## Phase plane and solver controls

```dynamics
x' = x - x^3
y' = -y
initial = [0.1, 0.4]
xrange = [-2, 2]
yrange = [-1, 1]
guess = [-1, 0]
guess = [1, 0]
trajectory = [-1.5, 0.5]
trajectory = [1.5, -0.5]
method = rk4
step = 0.01
```

Autonomous two-state systems get a normalized direction field, dashed nullclines, auxiliary orbits and equilibrium labels. Arrows are omitted at zero vectors. Add up to six `guess` and six `trajectory` lines. A damped Newton search uses a central-difference Jacobian and reports roots found in view. The grid search can miss roots or tangential nullclines. Eigenvalues classify the linearization. For a repeated nonzero real eigenvalue, the report distinguishes star and improper nodes. JSON keeps the stable or unstable node `type` and adds `subtype`. A linear center alone cannot establish nonlinear stability.

Adaptive Dormand–Prince 5(4) defaults to `rtol = 1e-9` and `atol = 1e-11`. `step` sets the first trial or fixed RK4 spacing. `maxStep` caps the spacing. Decreasing intervals integrate backward. Equal endpoints are rejected. `maxSteps` counts accepted and rejected attempts (default 10,000, maximum 50,000). RK45 retries a smaller step if an intermediate stage exceeds 10¹² in magnitude or becomes non-finite. Invalid initial values, step underflow or repeated rejection stop the solver. Stiff problems may require a different method. Editor blocks are limited to 65,536 UTF-16 units and the worker time budget.

**Copy solution as JSON** exports the accepted time grid, states and diagnostics. **Copy time series SVG** and **Copy phase portrait SVG** export standalone vector figures. Only explicit copy commands write to the clipboard, the sole permission. No network, document edits, assigned shortcuts or runtime dependencies.

## Verification

Run `node test/verify.mjs` here on macOS with Node, Apple JSC and `xmllint`. It compares emitted bytes across engines, validates every figure and runs 700 seeded systems, 700 stability checks, edge tests and scale benchmarks. `npm test` runs the Node suites without installing packages.

MIT © 2026 Floof Logic LLC
