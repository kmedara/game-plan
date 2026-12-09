import { nextSeats, seatChoices } from './carpool-section';

describe('seat picker', () => {
  it('shows 1-4, adding the current offer when it is higher', () => {
    expect(seatChoices(undefined)).toEqual([1, 2, 3, 4]);
    expect(seatChoices(3)).toEqual([1, 2, 3, 4]);
    expect(seatChoices(6)).toEqual([1, 2, 3, 4, 6]);
  });

  it('plus goes one past 4 or the current offer, stopping at 8', () => {
    expect(nextSeats(undefined)).toBe(5);
    expect(nextSeats(2)).toBe(5);
    expect(nextSeats(5)).toBe(6);
    expect(nextSeats(7)).toBe(8);
    expect(nextSeats(8)).toBeUndefined();
  });
});
