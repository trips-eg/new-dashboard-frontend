import { Component, Input, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { STAFF_UI } from 'src/app/demo/pages/staff-analytics/staff-ui';
import { CardData } from '../core/last-answers';
import { StaffHttp } from '../core/staff-http';

/** GET /api/staff/scanner/summary: paid outing bookings and their tickets (a ticket is one seat), used and not. */
export interface ScanSummary {
  bookings: number;
  tickets: number;
  usedBookings: number;
  usedTickets: number;
  notUsedBookings: number;
  notUsedTickets: number;
  notUsedStillValidTickets: number;
  notUsedDayPassedTickets: number;
}

/**
 * The outing tickets in numbers (the owner, 30 Dec 2026), above the scan history and on the home. Without outing
 * bookings, or while the server can't say, it takes no place.
 */
@Component({
  selector: 'app-scan-summary',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...STAFF_UI],
  template: `
    <section class="ts-section" *ngIf="data.value?.bookings" data-scan-summary>
      <div class="ts-section__head" *ngIf="heading">
        <div class="ts-section__title"><h2>{{ 'STAFF_UI.SCAN_SUMMARY' | translate }}</h2></div>
        <a class="ts-section__action" routerLink="/v/scanner/history" *ngIf="historyLink">{{ 'APP.scanHistory' | translate }}</a>
      </div>
      <div class="ts-kpi-grid" *ngIf="data.value as s">
        <ts-kpi [label]="'STAFF_UI.ALL_BOOKINGS' | translate" icon="ti ti-calendar-event" tone="info" [value]="s.bookings | tsNum"></ts-kpi>
        <ts-kpi [label]="'STAFF_UI.ALL_TICKETS' | translate" icon="ti ti-ticket" tone="neutral" [value]="s.tickets | tsNum"></ts-kpi>
        <ts-kpi
          [label]="'STAFF_UI.TICKETS_USED' | translate"
          icon="ti ti-circle-check"
          tone="success"
          [value]="s.usedTickets | tsNum"
          [footnote]="'STAFF_UI.OF_BOOKINGS' | translate: { n: s.usedBookings | tsNum, p: share(s.usedTickets, s.tickets) | tsNum: 'pct' }"
        ></ts-kpi>
        <ts-kpi
          [label]="'STAFF_UI.TICKETS_NOT_USED' | translate"
          icon="ti ti-clock"
          tone="pending"
          [value]="s.notUsedTickets | tsNum"
          [footnote]="'STAFF_UI.OF_BOOKINGS' | translate: { n: s.notUsedBookings | tsNum, p: share(s.notUsedTickets, s.tickets) | tsNum: 'pct' }"
        >
          <div class="ts-kpi__boxes" *ngIf="s.notUsedTickets">
            <div class="ts-kpi__box">
              <span class="ts-kpi__box-label">{{ 'STAFF_UI.STILL_VALID' | translate }}</span>
              <strong>{{ s.notUsedStillValidTickets | tsNum }}</strong>
            </div>
            <div class="ts-kpi__box is-soft">
              <span class="ts-kpi__box-label">{{ 'STAFF_UI.DAY_PASSED' | translate }}</span>
              <strong>{{ s.notUsedDayPassedTickets | tsNum }}</strong>
            </div>
          </div>
        </ts-kpi>
      </div>
    </section>
  `
})
export class ScanSummaryComponent implements OnInit, OnDestroy {
  private readonly http = inject(StaffHttp);
  /** The title over the numbers; the scan history has its own. */
  @Input() heading = true;
  @Input() historyLink = false;
  readonly data = new CardData<ScanSummary>();

  ngOnInit(): void {
    this.data.load('scan-summary', () => this.http.get<ScanSummary>('/api/staff/scanner/summary'));
  }

  ngOnDestroy(): void {
    this.data.destroy();
  }

  share(part: number, all: number): number {
    return all ? Math.round((part * 100) / all) : 0;
  }
}
