/**
 * Nonlinear DC solver (nodal analysis + Newton-Raphson).
 *
 * Knows nothing about the breadboard: it receives numbered nodes and
 * primitive elements, and returns the voltage of every node.
 */

const GMIN = 1e-10; // leak to 0V on every free node, so floating nodes stay solvable
const VOLTAGE_TOLERANCE = 1e-7;
const MAX_ITERATIONS = 300;

/** Current and slope of a PN junction at voltage v. */
function junction(v, is, nvt) {
  const e = Math.exp(v / nvt);
  return { i: is * (e - 1), g: (is / nvt) * e };
}

/** SPICE-style junction limiting: stops the exponential from overflowing between iterations. */
function limitJunction(vNew, vOld, is, nvt) {
  const vCrit = nvt * Math.log(nvt / (Math.SQRT2 * is));
  if (vNew <= vCrit || Math.abs(vNew - vOld) <= 2 * nvt) return vNew;
  if (vOld <= 0) return nvt * Math.log(vNew / nvt);
  const arg = 1 + (vNew - vOld) / nvt;
  return arg > 0 ? vOld + nvt * Math.log(arg) : vCrit;
}

/** Gaussian elimination with partial pivoting. Destroys `a` and `b`. */
export function solveLinear(a, b) {
  const n = b.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
    }
    if (a[pivot][col] === 0) return null;
    [a[col], a[pivot]] = [a[pivot], a[col]];
    [b[col], b[pivot]] = [b[pivot], b[col]];

    for (let r = col + 1; r < n; r++) {
      const factor = a[r][col] / a[col][col];
      if (factor === 0) continue;
      for (let k = col; k < n; k++) a[r][k] -= factor * a[col][k];
      b[r] -= factor * b[col];
    }
  }
  const x = new Float64Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let sum = b[r];
    for (let k = r + 1; k < n; k++) sum -= a[r][k] * x[k];
    x[r] = sum / a[r][r];
  }
  return x;
}

/** Ebers-Moll terminal currents (flowing into the device) and their slopes. */
function npnCurrents(q, vbe, vbc) {
  const f = junction(vbe, q.is, q.vt);
  const r = junction(vbc, q.is, q.vt);
  return {
    ic: f.i - r.i * (1 + 1 / q.br),
    ib: f.i / q.bf + r.i / q.br,
    dIcBe: f.g,
    dIcBc: -r.g * (1 + 1 / q.br),
    dIbBe: f.g / q.bf,
    dIbBc: r.g / q.br
  };
}

export function diodeCurrent(d, voltages) {
  return junction(voltages[d.a] - voltages[d.k], d.is, d.nvt).i;
}

export function npnTerminalCurrents(q, voltages) {
  const { ic, ib } = npnCurrents(q, voltages[q.b] - voltages[q.e], voltages[q.b] - voltages[q.c]);
  return { ic, ib };
}

/**
 * @param {object} net
 * @param {number} net.nodeCount
 * @param {Map<number, number>} net.fixed          node -> imposed voltage
 * @param {{a,b,r}[]} net.resistors
 * @param {{a,b,i}[]} net.sources          current sources, pushing i into node a and out of b
 * @param {{a,k,is,nvt}[]} net.diodes
 * @param {{c,b,e,is,bf,br,vt}[]} net.npns
 * @returns {{ voltages: Float64Array, converged: boolean }}
 */
export function solveDC({ nodeCount, fixed, resistors = [], sources = [], diodes = [], npns = [] }) {
  const n = nodeCount;
  let v = new Float64Array(n);
  for (const [node, volts] of fixed) v[node] = volts;

  const diodeV = diodes.map(() => 0);
  const npnV = npns.map(() => ({ be: 0, bc: 0 }));

  for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
    const g = Array.from({ length: n }, () => new Float64Array(n));
    const rhs = new Float64Array(n);
    for (let i = 0; i < n; i++) g[i][i] = GMIN;

    for (const { a, b, r } of resistors) {
      const c = 1 / r;
      g[a][a] += c; g[b][b] += c;
      g[a][b] -= c; g[b][a] -= c;
    }

    for (const { a, b, i } of sources) {
      rhs[a] += i;
      rhs[b] -= i;
    }

    diodes.forEach((d, idx) => {
      const j = junction(diodeV[idx], d.is, d.nvt);
      const i0 = j.i - j.g * diodeV[idx];
      g[d.a][d.a] += j.g; g[d.k][d.k] += j.g;
      g[d.a][d.k] -= j.g; g[d.k][d.a] -= j.g;
      rhs[d.a] -= i0;
      rhs[d.k] += i0;
    });

    npns.forEach((q, idx) => {
      const { be, bc } = npnV[idx];
      const s = npnCurrents(q, be, bc);
      const stamp = (node, i, dBe, dBc) => {
        g[node][q.b] += dBe + dBc;
        g[node][q.e] -= dBe;
        g[node][q.c] -= dBc;
        rhs[node] -= i - dBe * be - dBc * bc;
      };
      stamp(q.c, s.ic, s.dIcBe, s.dIcBc);
      stamp(q.b, s.ib, s.dIbBe, s.dIbBc);
      stamp(q.e, -(s.ic + s.ib), -(s.dIcBe + s.dIbBe), -(s.dIcBc + s.dIbBc));
    });

    for (const [node, volts] of fixed) {
      g[node].fill(0);
      g[node][node] = 1;
      rhs[node] = volts;
    }

    const next = solveLinear(g, rhs);
    if (!next) return { voltages: v, converged: false };

    let delta = 0;
    for (let i = 0; i < n; i++) delta = Math.max(delta, Math.abs(next[i] - v[i]));
    v = next;

    // Track how far each junction still is from the voltage it was linearized at
    const advance = (vNew, vOld, is, nvt) => {
      const limited = limitJunction(vNew, vOld, is, nvt);
      delta = Math.max(delta, Math.abs(vNew - limited));
      return limited;
    };
    diodes.forEach((d, idx) => {
      diodeV[idx] = advance(v[d.a] - v[d.k], diodeV[idx], d.is, d.nvt);
    });
    npns.forEach((q, idx) => {
      npnV[idx].be = advance(v[q.b] - v[q.e], npnV[idx].be, q.is, q.vt);
      npnV[idx].bc = advance(v[q.b] - v[q.c], npnV[idx].bc, q.is, q.vt);
    });

    if (delta < VOLTAGE_TOLERANCE) return { voltages: v, converged: true };
  }
  return { voltages: v, converged: false };
}
