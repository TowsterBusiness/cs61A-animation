// Integer stand-ins for the trig the draw language needs. sin and cos return
// thousandths (−1000..1000). atan2 and acos return whole degrees. Angles use
// the canvas axis, where y grows downward, so a positive angle turns clockwise.

export function sinMilli(degrees) {
  return Math.round(Math.sin((degrees * Math.PI) / 180) * 1000);
}

export function cosMilli(degrees) {
  return Math.round(Math.cos((degrees * Math.PI) / 180) * 1000);
}

export function atan2Degrees(y, x) {
  return Math.round((Math.atan2(y, x) * 180) / Math.PI);
}

// `milli` is a cosine in thousandths. Values outside [−1000, 1000] are clamped.
export function acosDegrees(milli) {
  const c = Math.max(-1000, Math.min(1000, milli)) / 1000;
  return Math.round((Math.acos(c) * 180) / Math.PI);
}

export function isqrt(n) {
  return Math.floor(Math.sqrt(n));
}
