import { describe, expect, it } from 'vitest';
import { cabinFit } from './cabin';

const limit = { heightCm: 55, widthCm: 40, depthCm: 20, maxWeightKg: 10 };

describe('cabinFit', () => {
  it('fits when every sorted dimension is within the limit', () => {
    expect(cabinFit({ heightCm: 54, widthCm: 39, depthCm: 20, weightKg: 3 }, limit)).toEqual({
      fits: true,
      unknown: false,
      weightOk: true,
    });
  });
  it('ignores orientation', () => {
    expect(cabinFit({ heightCm: 20, widthCm: 55, depthCm: 40 }, limit).fits).toBe(true);
  });
  it('fails when one dimension is too large', () => {
    expect(cabinFit({ heightCm: 56, widthCm: 30, depthCm: 20 }, limit).fits).toBe(false);
    expect(cabinFit({ heightCm: 50, widthCm: 30, depthCm: 25 }, limit).fits).toBe(false);
  });
  it('fails when too heavy, but only if both weights are known', () => {
    expect(cabinFit({ heightCm: 50, widthCm: 30, depthCm: 20, weightKg: 12 }, limit).fits).toBe(
      false,
    );
    expect(cabinFit({ heightCm: 50, widthCm: 30, depthCm: 20 }, limit)).toMatchObject({
      fits: true,
      weightOk: null,
    });
    expect(
      cabinFit(
        { heightCm: 50, widthCm: 30, depthCm: 20, weightKg: 12 },
        { ...limit, maxWeightKg: null },
      ).fits,
    ).toBe(true);
  });
  it('is unknown without dimensions', () => {
    expect(cabinFit({ heightCm: 50 }, limit)).toEqual({
      fits: false,
      unknown: true,
      weightOk: null,
    });
  });
});
