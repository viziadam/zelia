/** Cabin-bag compatibility (SPEC 4.3 filter, 4.4 cabin checker). Sizes come from the admin, never hard-coded. */

export type Dimensions = { heightCm: number; widthCm: number; depthCm: number };
export type CabinLimit = Dimensions & { maxWeightKg?: number | null };

export type CabinFit = {
  fits: boolean;
  /** true when any of the three dimensions is unknown, so we cannot say. */
  unknown: boolean;
  weightOk: boolean | null;
};

/**
 * Compares sorted dimensions (largest with largest) so the orientation of the bag does not matter.
 * Weight is only checked when both the product weight and the limit are known.
 */
export function cabinFit(
  product: { [K in keyof Dimensions]?: number | null } & { weightKg?: number | null },
  limit: CabinLimit,
): CabinFit {
  const { heightCm, widthCm, depthCm } = product;
  if (heightCm == null || widthCm == null || depthCm == null)
    return { fits: false, unknown: true, weightOk: null };
  const p = [heightCm, widthCm, depthCm].sort((a, b) => a - b);
  const l = [limit.heightCm, limit.widthCm, limit.depthCm].sort((a, b) => a - b);
  const sizeOk = p.every((v, i) => v <= l[i]!);
  const weightOk =
    product.weightKg != null && limit.maxWeightKg != null
      ? product.weightKg <= limit.maxWeightKg
      : null;
  return { fits: sizeOk && weightOk !== false, unknown: false, weightOk };
}
