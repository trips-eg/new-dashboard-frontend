import { TestBed } from '@angular/core/testing';
import { ActivatedRoute } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { StaffHttp } from '../core/staff-http';
import { P, StaffSession } from '../core/session';
import { StaffText } from '../ui/kit';
import { StaffDialogs } from '../ui/dialogs';
import { BookingDetails, BookingsApi, paidInstaPayCancelBody } from './bookings-api';
import { BookingDetailsComponent } from './booking-details.component';

/**
 * 15 Dec 2026: an admin cancels a paid (completed) InstaPay booking from the booking page, choosing each time where
 * the money goes: the customer's wallet, or back by hand through InstaPay. The reason is optional.
 */
describe('cancel a paid InstaPay booking', () => {
  let calls: { method: string; path: string; body?: unknown }[];
  let fail: boolean;
  let perms: string[];
  let done: string[];
  let errors: unknown[];

  const details = (actions: Partial<BookingDetails['actions']> = {}): BookingDetails => ({
    id: 41,
    reference: 'TR-41',
    createDate: '2026-12-15T10:00:00',
    status: 9,
    statusName: 'مكتمل',
    payChannel: 'instapay',
    customer: {} as any,
    items: [],
    money: {},
    emails: [],
    actions: { canCancelPaidInstaPay: true, paidInstaPayWalletRefund: 1250.5, ...actions }
  });

  beforeEach(() => {
    calls = [];
    fail = false;
    perms = [P.bookingEdit, P.bookingRefund];
    done = [];
    errors = [];
    const rec =
      (method: string) =>
      (path: string, a?: unknown): Observable<unknown> => {
        calls.push({ method, path, body: a });
        if (fail) return throwError(() => new Error('refused'));
        return of(method === 'GET' ? details() : { status: 10 });
      };
    TestBed.configureTestingModule({
      providers: [
        { provide: StaffHttp, useValue: { get: rec('GET'), post: rec('POST'), put: rec('PUT') } },
        { provide: StaffSession, useValue: { can: (p: string) => perms.includes(p) } },
        {
          provide: StaffText,
          useValue: { tr: (k: string) => (k === 'APP.egp' ? 'ج.م' : k), showDone: (m: string) => done.push(m), showError: (e: unknown) => errors.push(e) }
        },
        { provide: StaffDialogs, useValue: {} },
        { provide: ActivatedRoute, useValue: { snapshot: { params: { id: '41' }, data: {} } } }
      ]
    });
  });

  const component = (): BookingDetailsComponent => {
    const c = TestBed.runInInjectionContext(() => new BookingDetailsComponent());
    c.ngOnInit();
    calls = [];
    return c;
  };

  it('sends the choice and the reason, blank reason as none', () => {
    expect(paidInstaPayCancelBody(true, '  الرحلة اتلغت  ')).toEqual({ refundToWallet: true, reason: 'الرحلة اتلغت' });
    expect(paidInstaPayCancelBody(false, '   ')).toEqual({ refundToWallet: false, reason: null });
    expect(paidInstaPayCancelBody(false)).toEqual({ refundToWallet: false, reason: null });

    TestBed.inject(BookingsApi).cancelPaidInstaPay(41, true, 'x').subscribe();
    expect(calls).toEqual([{ method: 'POST', path: '/api/staff/bookings/41/cancel-paid-instapay', body: { refundToWallet: true, reason: 'x' } }]);
  });

  it('opens with nothing picked, then cancels to the wallet and reloads the booking', () => {
    const c = component();
    expect(c.walletAmount).toBe('1,250.5 ج.م');
    c.openInstaCancel();
    expect(c.instaCancel).toEqual({ open: true, choice: null, reason: '' });
    c.submitInstaCancel(); // nothing picked: no call
    expect(calls).toEqual([]);

    c.instaCancel.choice = 'wallet';
    c.instaCancel.reason = 'العميل طلب';
    c.submitInstaCancel();
    expect(calls[0]).toEqual({ method: 'POST', path: '/api/staff/bookings/41/cancel-paid-instapay', body: { refundToWallet: true, reason: 'العميل طلب' } });
    expect(calls[1].method).toBe('GET'); // the booking again, with its cancellation
    expect(done).toEqual(['APP.icDoneWallet']);
    expect(c.instaCancel.open).toBeFalse();
    expect(c.busy).toBeFalse();
  });

  it('cancels with the money back by hand', () => {
    const c = component();
    c.openInstaCancel();
    c.instaCancel.choice = 'hand';
    c.submitInstaCancel();
    expect(calls[0].body).toEqual({ refundToWallet: false, reason: null });
    expect(done).toEqual(['APP.icDoneHand']);
  });

  it('keeps the sheet open on a refusal and shows the error', () => {
    const c = component();
    c.openInstaCancel();
    c.instaCancel.choice = 'hand';
    fail = true;
    c.submitInstaCancel();
    expect(errors.length).toBe(1);
    expect(c.instaCancel.open).toBeTrue();
    expect(c.busy).toBeFalse();
  });

  it('offers the wallet only with the refund permission', () => {
    const c = component();
    expect(c.canRefundToWallet).toBeTrue();
    perms = [P.bookingEdit];
    expect(c.canRefundToWallet).toBeFalse();
  });
});
