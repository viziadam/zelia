/** Variant switching on the product page (SPEC 4.4): every variant keeps its own URL, stock and SKU. */

export type VariantInfo = {
  id: string;
  color: string | null;
  size: string | null;
  available: number;
};

export type VariantChoice = {
  /** Option key of the axis value (e.g. "negru", "M"). */
  key: string;
  /** The variant to open when this choice is picked. */
  targetId: string;
  active: boolean;
  soldOut: boolean;
};

const prefer = (list: VariantInfo[]) => list.find((v) => v.available > 0) ?? list[0]!;

/**
 * Colour choices keep the current size when that colour has it, otherwise fall back to an available
 * variant of the colour. Size choices are those of the current colour.
 */
export function variantChoices(
  variants: readonly VariantInfo[],
  currentId: string,
): { colors: VariantChoice[]; sizes: VariantChoice[] } {
  const current = variants.find((v) => v.id === currentId);
  if (!current) return { colors: [], sizes: [] };

  const colors: VariantChoice[] = [];
  for (const color of new Set(variants.flatMap((v) => (v.color ? [v.color] : [])))) {
    const ofColor = variants.filter((v) => v.color === color);
    const sameSize = ofColor.filter((v) => v.size === current.size);
    const target = sameSize.length ? prefer(sameSize) : prefer(ofColor);
    colors.push({
      key: color,
      targetId: color === current.color ? current.id : target.id,
      active: color === current.color,
      soldOut: (color === current.color ? current : target).available <= 0,
    });
  }

  const sizes: VariantChoice[] = [];
  const ofCurrentColor = variants.filter((v) => v.color === current.color);
  for (const v of ofCurrentColor) {
    if (!v.size || sizes.some((s) => s.key === v.size)) continue;
    sizes.push({
      key: v.size,
      targetId: v.id,
      active: v.id === current.id,
      soldOut: v.available <= 0,
    });
  }
  return { colors, sizes: sizes.length > 1 || sizes.some((s) => s.active) ? sizes : [] };
}
