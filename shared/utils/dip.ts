export function calculateDipLiters(radiusCm: number, lengthCm: number, liquidDepthCm: number): number {
  if (!Number.isFinite(radiusCm) || !Number.isFinite(lengthCm) || !Number.isFinite(liquidDepthCm)
    || radiusCm <= 0 || lengthCm <= 0 || liquidDepthCm < 0 || liquidDepthCm > 2 * radiusCm) {
    throw new Error('Radius, length, and dip must describe a valid horizontal tank measurement.');
  }

  const segment = radiusCm - liquidDepthCm;
  const acosArg = Math.max(-1, Math.min(1, segment / radiusCm));
  const sqrtTerm = Math.sqrt(Math.max(0, 2 * radiusCm * liquidDepthCm - liquidDepthCm ** 2));
  const volumeCm3 = lengthCm * (radiusCm ** 2 * Math.acos(acosArg) - segment * sqrtTerm);
  return Math.round((volumeCm3 / 1000) * 100) / 100;
}
