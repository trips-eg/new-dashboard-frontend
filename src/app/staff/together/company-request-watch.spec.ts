import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { ToastrService } from 'ngx-toastr';
import { Observable, Subject, of, throwError } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffText } from '../ui/kit';
import { COMPANY_REQUESTS_CHECK_MS, CompanyRequestWatch } from './company-request-watch';
import { TogetherApi } from './together-api';

const row = (id: number) => ({ id, company: `شركة ${id}`, people: 40 });

describe('the admins and the admin team are told about company requests (31 Dec 2026)', () => {
  let answer: () => Observable<any>;
  let asked: (string | null | undefined)[];
  let toasts: string[];
  let options: any[];
  let tap: Subject<void>;
  let opened: unknown[][];
  let session: { can: () => boolean; isVendor: boolean; username: string };
  const newCompanies = signal<number | null>(null);

  beforeEach(() => {
    jasmine.clock().install();
    ['mai', 'samira'].forEach((u) => localStorage.removeItem(`companyRequests.told.${u}`));
    [asked, toasts, options, tap, opened] = [[], [], [], new Subject<void>(), []];
    session = { can: () => true, isVendor: false, username: 'mai' };
    TestBed.configureTestingModule({
      providers: [
        { provide: TogetherApi, useValue: { newCompanies, companyRequests: (s: string) => (asked.push(s), answer()) } },
        { provide: StaffSession, useValue: session },
        { provide: StaffText, useValue: { tr: (k: string, p?: any) => `${k} ${p?.company ?? p?.n ?? ''}`.trim() } },
        { provide: ToastrService, useValue: { info: (m: string, _t: string, o: any) => (toasts.push(m), options.push(o), { onTap: tap }) } },
        { provide: Router, useValue: { navigate: (x: unknown[]) => opened.push(x) } }
      ]
    });
  });
  afterEach(() => jasmine.clock().uninstall());

  const next = (...ids: number[]) => {
    answer = () => of(ids.map(row));
    jasmine.clock().tick(COMPANY_REQUESTS_CHECK_MS);
  };

  it('tells what waits at the first opening, then each new request once, and a click opens the requests', () => {
    answer = () => of([row(1), row(2)]);
    const w = TestBed.inject(CompanyRequestWatch);
    w.start();
    expect(asked).toEqual(['new']);
    expect(toasts).toEqual(['TOGETHER.crNewMany 2']);
    expect(newCompanies()).toBe(2);
    next(1, 2);
    expect(toasts.length).toBe(1);
    next(3, 1, 2);
    expect(toasts[1]).toBe('TOGETHER.crNewOne شركة 3');
    expect(options[1].disableTimeOut).toBeTrue();
    tap.next();
    expect(opened.at(-1)).toEqual(['/a/more/together/companies']);
    // answered: the badge goes down with no message; the page opened again says nothing twice
    next(3);
    w.start();
    expect([toasts.length, newCompanies()]).toEqual([2, 1]);
    w.stop();
  });

  it('another account on the same computer is told too', () => {
    answer = () => of([row(5)]);
    const w = TestBed.inject(CompanyRequestWatch);
    w.start();
    session.username = 'samira';
    w.start();
    expect(toasts.length).toBe(2);
    w.stop();
  });

  it('a failed question waits for the next; a vendor, no permission or signed out asks nothing', () => {
    answer = () => throwError(() => new Error('down'));
    const w = TestBed.inject(CompanyRequestWatch);
    w.start();
    expect(toasts).toEqual([]);
    next(7);
    expect(toasts.length).toBe(1);
    w.stop();
    const before = asked.length;
    jasmine.clock().tick(COMPANY_REQUESTS_CHECK_MS * 2);
    session.isVendor = true;
    w.start();
    session.isVendor = false;
    session.can = () => false;
    w.start();
    jasmine.clock().tick(COMPANY_REQUESTS_CHECK_MS * 2);
    expect(asked.length).toBe(before);
  });
});
