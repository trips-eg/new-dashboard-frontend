import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CustomRequestComponent } from './requests.component';

/** 30 Dec 2026, the owner: the bookings a customer made before are counted from the completed ones only, in the dashboard too. */
describe('custom request: past bookings', () => {
  const load = (answer: unknown[]) => {
    const post = jasmine.createSpy('post').and.returnValue(of(answer));
    const screen = Object.create(CustomRequestComponent.prototype);
    Object.assign(screen, { api: { viewers: () => of([]) }, http: { post }, id: 5, r: { customerId: 7, offers: [] }, bookings: null });
    screen.loadExtras();
    return { screen, post };
  };

  beforeEach(() => TestBed.configureTestingModule({}));

  it('counts the completed bookings, not every try', () => {
    const { screen, post } = load([{ total: 13, completed: 2, cancelled: 9 }]);
    expect(post).toHaveBeenCalledOnceWith('/api/staff/customers/booking-counts', { userIds: [7] });
    expect(screen.bookings).toBe(2);
  });

  it('shows 0 for a customer whose tries were all cancelled or unpaid', () => {
    expect(load([{ total: 4, completed: 0, cancelled: 4 }]).screen.bookings).toBe(0);
  });

  it('shows nothing when the server sends no counts', () => {
    expect(load([]).screen.bookings).toBeNull();
  });
});
