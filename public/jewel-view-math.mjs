/** Fit a bounding sphere at every orientation, including narrow phone screens. */
export function jewelryFitDistance(radius, aspect, verticalFov = 35, padding = 1.12) {
  if (![radius, aspect, verticalFov, padding].every(Number.isFinite) || radius <= 0 || aspect <= 0 || verticalFov <= 0 || verticalFov >= 180 || padding < 1) throw new RangeError('Invalid jewelry view bounds');
  const halfVertical = verticalFov * Math.PI / 360;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * aspect);
  return radius * padding / Math.sin(Math.min(halfVertical, halfHorizontal));
}
