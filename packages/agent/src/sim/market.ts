/** Generator harga untuk simulasi: random walk log-normal (GBM) dengan seed, jadi hasil bisa diulang. */

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(r: () => number): number {
  const u = Math.max(r(), 1e-12), v = r();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface PricePathOpts {
  start: number;
  annualVol: number;
  /** tren tahunan, 0 = tanpa arah. */
  annualDrift?: number;
  days: number;
  stepMinutes: number;
  seed: number;
}

export function pricePath(o: PricePathOpts): number[] {
  const r = rng(o.seed);
  const dt = o.stepMinutes / (365 * 24 * 60);
  const steps = Math.round((o.days * 24 * 60) / o.stepMinutes);
  const mu = o.annualDrift ?? 0;
  const out = [o.start];
  let p = o.start;
  for (let i = 0; i < steps; i++) {
    p *= Math.exp((mu - 0.5 * o.annualVol ** 2) * dt + o.annualVol * Math.sqrt(dt) * gaussian(r));
    out.push(p);
  }
  return out;
}
