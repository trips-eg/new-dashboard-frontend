import { Injectable, inject } from '@angular/core';
import { BehaviorSubject, Observable, map, tap } from 'rxjs';
import { StaffHttp } from '../core/staff-http';

/** ProductNeedingDatesDto: a product customers still see and can't book any more. */
export interface NeedsDatesRow {
  itemType: number;
  itemId: number;
  name: string;
  vendorId: number;
  vendorName: string | null;
  imageUrl: string | null;
  kind: number | null;
  reason: 'ended' | 'noDates' | 'agreementEnded';
  lastDate: string | null;
  daysSince: number | null;
  upcomingBookings: number;
}

/** GET api/staff/products/needs-dates (admins); [count$] is the red number on its menu entry and the home's card, null until known. */
@Injectable({ providedIn: 'root' })
export class NeedsDatesApi {
  private readonly http = inject(StaffHttp);
  readonly count$ = new BehaviorSubject<number | null>(null);
  private askedAt = 0;

  list(): Observable<NeedsDatesRow[]> {
    return this.http.get<{ items: NeedsDatesRow[] }>('/api/staff/products/needs-dates').pipe(
      map((d) => d?.items ?? []),
      tap((rows) => this.count$.next(rows.length))
    );
  }

  /** The count for the menu and the home: one call for both, again after five minutes, and left out quietly when it does not come. */
  loadCount(): void {
    if (Date.now() - this.askedAt < 300_000) return;
    this.askedAt = Date.now();
    this.list().subscribe({ error: () => (this.askedAt = 0) });
  }
}
