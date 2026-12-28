import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Observable, Subject, of, throwError } from 'rxjs';
import { PagedList } from '../core/query';
import { StaffSession } from '../core/session';
import { StaffHttp } from '../core/staff-http';
import { StaffText } from '../ui/kit';
import { BOOKINGS_CHECK_MS, BookingWatch, BookingsPulse } from './booking-watch';

const item = (id: number, receipt = false, mine = false) => ({ id, reference: `TR-${id}`, receipt, mine });

describe('the bookings refresh by themselves with a sound (28 Dec 2026)', () => {
  let answer: () => Observable<BookingsPulse>;
  let asked: number;
  let toasts: string[];
  let tap: Subject<void>;
  let opened: unknown[][];
  let notes: number;
  let may: boolean;
  const RealAudio = (window as any).AudioContext;

  beforeEach(() => {
    jasmine.clock().install();
    localStorage.removeItem('bookings.sound');
    localStorage.removeItem('bookings.rang');
    [asked, toasts, tap, opened, notes, may] = [0, [], new Subject<void>(), [], 0, true];
    const param = () => ({ setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, value: 0 });
    const node = () => ({ connect: (n: unknown) => n, start: () => notes++, stop: () => undefined, frequency: param(), gain: param(), type: '' });
    (window as any).AudioContext = class {
      state = 'running';
      currentTime = 0;
      resume = () => Promise.resolve();
      createOscillator = node;
      createGain = node;
    };
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: StaffHttp, useValue: { get: () => (asked++, answer()) } },
        { provide: StaffSession, useValue: { can: () => may, isVendor: false } },
        { provide: StaffText, useValue: { tr: (k: string, p?: any) => `${k} ${p?.ref ?? p?.n ?? ''}`.trim() } },
        { provide: ToastrService, useValue: { info: (m: string) => (toasts.push(m), { onTap: tap }) } },
        { provide: Router, useValue: { navigate: (x: unknown[]) => opened.push(x) } }
      ]
    });
  });
  afterEach(() => {
    jasmine.clock().uninstall();
    (window as any).AudioContext = RealAudio;
  });

  const started = (first: BookingsPulse) => {
    answer = () => of(first);
    const w = TestBed.inject(BookingWatch);
    const changes = { n: 0 };
    w.changed.subscribe(() => changes.n++);
    w.start();
    return { w, changes };
  };
  const next = (p: BookingsPulse) => {
    answer = () => of(p);
    jasmine.clock().tick(BOOKINGS_CHECK_MS);
  };

  it('rings for a new booking and a new receipt, not for what was there, and refreshes the open list', () => {
    const { w, changes } = started({ signature: 'a', items: [item(1), item(2, true)] });
    expect([toasts.length, notes, changes.n]).toEqual([0, 0, 0]);

    next({ signature: 'a', items: [item(1), item(2, true)] });
    expect([toasts.length, notes, changes.n]).toEqual([0, 0, 0]);

    next({ signature: 'b', items: [item(3), item(1), item(2, true)] });
    expect(toasts).toEqual(['APP.bkNewBooking TR-3']);
    expect([notes, changes.n]).toEqual([2, 1]);
    tap.next();
    expect(opened).toEqual([['/a/bookings', 3]]);

    next({ signature: 'c', items: [item(4, true), item(3), item(1), item(2, true)] });
    expect(toasts[1]).toBe('APP.bkNewReceipt TR-4');
    expect(notes).toBe(5); // a receipt has its own three notes
    tap.next();
    expect(opened[1]).toEqual(['/a/bookings', 4, 'instapay']);
    w.stop();
  });

  it('a reviewed receipt, my own confirmation and a cancellation change the list without a sound', () => {
    const { w, changes } = started({ signature: 'a', items: [item(2, true)] });
    next({ signature: 'b', items: [item(2)] });
    next({ signature: 'c', items: [item(5, false, true), item(2)] });
    next({ signature: 'd', items: [item(2)] });
    next({ signature: 'e', items: [item(5), item(2)] });
    expect([toasts.length, notes, changes.n]).toEqual([0, 0, 4]);
    w.stop();
  });

  it('several at once ring once; the sound switched off keeps the message', () => {
    const { w } = started({ signature: 'a', items: [] });
    next({ signature: 'b', items: [item(1), item(2, true), item(3)] });
    expect([toasts, notes]).toEqual([['APP.bkNewBookings 3'], 3]);
    w.setSound(false);
    next({ signature: 'c', items: [item(4), item(1), item(2, true), item(3)] });
    expect([toasts.length, notes]).toEqual([2, 3]);
    expect(localStorage.getItem('bookings.sound')).toBe('off');
    w.stop();
  });

  it('another tab already rang for it: the message only', () => {
    const { w } = started({ signature: 'a', items: [] });
    localStorage.setItem('bookings.rang', JSON.stringify(['b9']));
    next({ signature: 'b', items: [item(9)] });
    expect([toasts.length, notes]).toEqual([1, 0]);
    w.stop();
  });

  it('a failed question waits for the next; signed out asks nothing; no permission asks nothing', () => {
    const { w, changes } = started({ signature: 'a', items: [] });
    answer = () => throwError(() => new Error('down'));
    jasmine.clock().tick(BOOKINGS_CHECK_MS);
    next({ signature: 'b', items: [item(1)] });
    expect([toasts.length, changes.n]).toEqual([1, 1]);
    w.stop();
    const before = asked;
    jasmine.clock().tick(BOOKINGS_CHECK_MS * 3);
    may = false;
    w.start();
    jasmine.clock().tick(BOOKINGS_CHECK_MS * 3);
    expect(asked).toBe(before);
  });
});

describe('a list refreshed in place (28 Dec 2026)', () => {
  const rows = (n: number, from = 1) => Array.from({ length: n }, (_, i) => ({ id: from + i }));
  const page = (data: { id: number }[], total: number, more: boolean) =>
    of({ page: { pageIndex: 1, pageSize: data.length, count: data.length, itemsCount: total, pagesCount: 1, hasNextPage: more, data } });

  it('keeps the pages already scrolled, shows no spinner, and a failure leaves the rows', () => {
    const asked: { pageIndex: number; pageSize: number }[] = [];
    let reply: () => Observable<any> = () => page(rows(20), 60, true);
    const list = new PagedList<{ id: number }>((q) => (asked.push({ pageIndex: q.pageIndex, pageSize: q.pageSize }), reply()));
    reply = () => page(rows(20, 21), 60, true);
    list.loadMore();
    expect(list.items.length).toBe(40);

    const slow = new Subject<any>();
    reply = () => slow;
    list.refreshQuiet();
    expect([list.loading, list.updating, list.items.length]).toEqual([false, false, 40]);
    expect(asked.at(-1)).toEqual({ pageIndex: 1, pageSize: 40 });
    page(rows(40, 0), 61, true).subscribe((p) => slow.next(p));
    expect([list.items[0].id, list.items.length, list.total]).toEqual([0, 40, 61]);

    reply = () => page(rows(20, 40), 61, true);
    list.loadMore();
    expect(asked.at(-1)).toEqual({ pageIndex: 3, pageSize: 20 });

    reply = () => throwError(() => new Error('down'));
    list.refreshQuiet();
    expect([list.error, list.items.length]).toEqual([null, 60]);
  });

  it('a list longer than one answer may carry is left as it is', () => {
    let asked = 0;
    const list = new PagedList<{ id: number }>(() => (asked++, page(rows(20), 500, true)));
    for (let i = 0; i < 5; i++) list.loadMore();
    asked = 0;
    list.refreshQuiet();
    expect(asked).toBe(0);
  });
});
