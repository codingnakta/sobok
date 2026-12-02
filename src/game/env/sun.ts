// Solar position (simplified NOAA / Astronomical Almanac formulas, accurate to ~0.5°).
// No location permission is needed: every village uses Seoul.

const RAD = Math.PI / 180;

export interface SunState {
  /** Elevation above the horizon in degrees. */
  elevation: number;
  /** True between solar midnight and solar noon (the sun is climbing). */
  rising: boolean;
}

export function sunState(date: Date, lat: number, lng: number): SunState {
  const n = date.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * RAD;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const eps = (23.439 - 0.0000004 * n) * RAD;
  const ra = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda));
  const dec = Math.asin(Math.sin(eps) * Math.sin(lambda));
  const gmst = (280.46061837 + 360.98564736629 * n) % 360;
  let h = (gmst + lng) * RAD - ra;
  h = Math.atan2(Math.sin(h), Math.cos(h)); // normalise to [-pi, pi]
  const phi = lat * RAD;
  const elevation = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h)) / RAD;
  return { elevation, rising: h < 0 };
}
