import { calculateWHZ, classifyWHZ } from './whoZScore';

describe('calculateWHZ', () => {
  it('scores inside the WHO tables', () => {
    // Boys 2–5 years at 65 cm: M = 7.4327, so the median weight gives 0.
    expect(calculateWHZ('7.4327', '65', 30, 'Male')).toBeCloseTo(0, 6);
    expect(calculateWHZ('2.441', '45', 0, 'Male')).toBeCloseTo(0, 6);
    expect(calculateWHZ('16', '105', 60, 'Female')).not.toBeNull();
  });

  it('gives no WHZ outside the table height range (no clamping)', () => {
    expect(calculateWHZ('4', '44.9', 3, 'Male')).toBeNull();
    expect(calculateWHZ('20', '110.5', 20, 'Male')).toBeNull();
    expect(calculateWHZ('6', '64.9', 24, 'Female')).toBeNull();
    expect(calculateWHZ('25', '120.5', 59, 'Male')).toBeNull();
  });

  it('gives no WHZ above 60 months, for sex Other or missing values', () => {
    expect(calculateWHZ('16', '105', 61, 'Female')).toBeNull();
    expect(calculateWHZ('9', '75', 12, 'Other')).toBeNull();
    expect(calculateWHZ('', '75', 12, 'Male')).toBeNull();
  });
});

describe('classifyWHZ', () => {
  it('uses the WHO cut-offs', () => {
    expect(classifyWHZ(-3.01)).toBe('SAM');
    expect(classifyWHZ(-3)).toBe('MAM');
    expect(classifyWHZ(-2)).toBe('Normal');
    expect(classifyWHZ(null)).toBeNull();
  });
});
