import { isChristmasSeason } from './christmas-decor';

describe('isChristmasSeason', () => {
  it('is on from 1 December to 8 January', () => {
    expect(isChristmasSeason(new Date(2026, 11, 1))).toBeTrue();
    expect(isChristmasSeason(new Date(2026, 11, 25))).toBeTrue();
    expect(isChristmasSeason(new Date(2027, 0, 1))).toBeTrue();
    expect(isChristmasSeason(new Date(2027, 0, 8, 23, 59))).toBeTrue();
  });

  it('is off the rest of the year', () => {
    expect(isChristmasSeason(new Date(2026, 10, 30, 23, 59))).toBeFalse();
    expect(isChristmasSeason(new Date(2027, 0, 9))).toBeFalse();
    expect(isChristmasSeason(new Date(2027, 5, 15))).toBeFalse();
  });
});
