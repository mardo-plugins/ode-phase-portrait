// System sine/cosine implementations can differ by one ulp. In a feedback
// loop that changes subsequent RK45 steps. Reduce to [-π/4,π/4] with a split
// π/2, then evaluate the sine or cosine series from the smallest term up.
// Above the range where the high-part product is exact, use native reduction.
function trig(x, offset) {
  if (Math.abs(x) > 524288) return offset ? Math.cos(x) : Math.sin(x);
  const n = Math.round(x * (2 / Math.PI));
  const r = (x - n * 1.5707963267341256) - n * 6.077100506506192e-11;
  const quadrant = (n + offset) & 3;
  const cosine = quadrant & 1;
  let sum = 1;
  for (let k = cosine ? 20 : 19; k >= 2; k -= 2) sum = 1 - r * r * sum / (k * (k - 1));
  const value = cosine ? sum : r * sum;
  return quadrant >= 2 ? -value : value;
}

export function sin(x) { return trig(x, 0); }
export function cos(x) { return trig(x, 1); }
