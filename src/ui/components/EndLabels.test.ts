import { describe, expect, it } from 'vitest';
import { spreadLabels } from './EndLabels';

describe('spreadLabels', () => {
  it('deja quietas las que no se tocan y conserva el orden', () => {
    expect(spreadLabels([100, 20, 60], 0, 200, 16)).toEqual([100, 20, 60]);
  });
  it('separa las que se enciman', () => {
    expect(spreadLabels([50, 52, 51], 0, 200, 16)).toEqual([50, 82, 66]);
  });
  it('no se sale por abajo', () => {
    expect(spreadLabels([198, 199], 0, 200, 16)).toEqual([184, 200]);
  });
});
