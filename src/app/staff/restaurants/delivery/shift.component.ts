import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT } from '../../ui/kit';
import { fmtTime } from '../../core/format';
import { BranchShift, ShiftDish } from './delivery-api';
import { RD_UI, RdScreen } from './delivery-ui';

const ROLE_KEY: Record<string, string> = { Manager: 'RD.roleManager', Cashier: 'RD.roleCashier', Courier: 'RD.roleCourier' };

/**
 * أ «أول الوردية: المنيو محدّث؟» of a branch (Trips Partners' ShiftStartScreen, 10 Dec 2026): close what ran out today
 * (each dish's «موجود النهارده؟» switch), then confirm. Yesterday's «طلع خلصان» after a confirmed menu shows on top (it
 * also went to the Trips team). Here the Trips team (or the vendor) sees and does it for the branch.
 */
@Component({
  selector: 'ts-rd-shift',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...RD_UI],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.shiftTitle' | translate" [subtitle]="subtitle"></ts-appbar>

      <ts-loading *ngIf="!s && loading"></ts-loading>
      <ts-error *ngIf="!s && !loading && error" [error]="error" (retry)="load()"></ts-error>

      <ng-container *ngIf="s">
        <ts-rd-step
          icon="ti ti-clipboard-check"
          [color]="s.confirmedAt ? 'var(--ts-ok-fg)' : 'var(--ts-navy)'"
          [bg]="s.confirmedAt ? 'var(--ts-ok-bg)' : 'var(--ts-selected)'"
          [title]="'RD.shiftTitle' | translate"
          [subtitle]="s.confirmedAt ? ('RD.shiftDone' | translate: { time: time(s.confirmedAt) }) : ('RD.shiftHint' | translate)"
        >
          <ts-tag *ngIf="s.confirmedAt" tone="ok" icon="ti ti-circle-check" step-action>{{ time(s.confirmedAt) }}</ts-tag>
        </ts-rd-step>

        <ts-rd-note *ngIf="s.incident as inc" tone="pending" [bold]="incidentHead(inc)">{{ incidentText(inc) }}</ts-rd-note>

        <section class="ts-section" *ngFor="let sec of sections">
          <div class="ts-spread rd-shift-head">
            <h2 class="ts-grow">{{ sec.name || '—' }}</h2>
            <small>{{ 'RD.availableToday' | translate }}</small>
          </div>
          <div class="ts-rd-line" *ngFor="let d of sec.dishes">
            <div class="ts-rd-line__main">
              <strong [class.rd-shift-out]="!d.available">{{ d.name }}</strong>
              <small *ngIf="!d.available" class="rd-shift-out-tag">{{ 'RD.outTillMorning' | translate }}</small>
            </div>
            <i *ngIf="switching.has(d.id)" class="pi pi-spin pi-spinner rd-shift-spin" aria-hidden="true"></i>
            <div *ngIf="!switching.has(d.id)" class="form-check form-switch m-0">
              <input
                type="checkbox"
                role="switch"
                class="form-check-input"
                [checked]="d.available"
                [attr.aria-label]="d.name"
                (change)="toggle(d, $any($event.target).checked)"
              />
            </div>
          </div>
        </section>

        <ts-rd-note tone="ok" icon="ti ti-bolt">{{ 'RD.shiftAfter' | translate: { time: shiftEnds } }}</ts-rd-note>
        <ts-rd-note>{{ 'RD.shiftRunsOut' | translate }}</ts-rd-note>

        <div class="ts-sticky-foot">
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="confirming" (click)="confirm()">
            <i *ngIf="confirming" class="pi pi-spin pi-spinner"></i><i *ngIf="!confirming" class="ti ti-check"></i>{{ 'RD.menuUpToDate' | translate }}
          </button>
          <button type="button" class="btn btn-link ts-wide-btn rd-shift-later" (click)="later()">{{ 'RD.later' | translate }}</button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rd-shift-head { margin-bottom: 4px; }
      .rd-shift-head h2 { font-size: 16px; font-weight: 700; margin: 0; }
      .rd-shift-head small { color: var(--ts-ink-faint); font-size: 12px; }
      .rd-shift-out { color: var(--ts-ink-faint); }
      .ts-rd-line__main small.rd-shift-out-tag { color: var(--ts-danger-ink); display: inline; margin-inline-start: 8px; }
      .rd-shift-spin { padding: 4px 10px; color: var(--ts-ink-muted); }
      .form-switch .form-check-input { width: 2.6em; height: 1.4em; cursor: pointer; }
      .rd-shift-later { min-height: 40px; font-size: 14px; }
      ts-rd-note { display: block; margin-bottom: 10px; }
    `
  ]
})
export class RdShiftComponent extends RdScreen implements OnInit {
  private readonly location = inject(Location);

  s: BranchShift | null = null;
  sections: { name: string; dishes: ShiftDish[] }[] = [];
  loading = true;
  error: unknown = null;
  confirming = false;
  readonly switching = new Set<number>();

  ngOnInit(): void {
    this.load();
  }

  load(quiet = false): void {
    if (!quiet) {
      this.loading = true;
      this.error = null;
    }
    this.subs.add(
      this.api.shift(this.rid, this.branchId).subscribe({
        next: (s) => {
          this.loading = false;
          this.show(s);
        },
        error: (e) => {
          this.loading = false;
          if (quiet) this.text.showError(e);
          else this.error = e;
        }
      })
    );
  }

  private show(s: BranchShift): void {
    this.s = s;
    const by = new Map<string, ShiftDish[]>();
    for (const d of s.dishes) {
      if (!by.has(d.section)) by.set(d.section, []);
      by.get(d.section)!.push(d);
    }
    this.sections = [...by.entries()].map(([name, dishes]) => ({ name, dishes }));
  }

  /** «فرع · الموظف (وظيفته)», or the restaurant while it loads. */
  get subtitle(): string {
    const s = this.s;
    if (!s) return this.restaurantName;
    const role = ROLE_KEY[s.staffRole] ? this.text.tr(ROLE_KEY[s.staffRole]) : s.staffRole;
    return this.join(this.restaurantName, s.branchName, s.staffName ? (role ? `${s.staffName} (${role})` : s.staffName) : null);
  }

  time(at: string | null | undefined): string {
    return fmtTime(at, this.text.arabic);
  }

  /** The end of the shift: a time of day as is, or the time of a date-time. */
  get shiftEnds(): string {
    const v = this.s?.shiftEnds ?? '';
    return v.includes('T') ? this.time(v) : v.slice(0, 5);
  }

  incidentHead(inc: Record<string, any>): string {
    return this.text.tr('RD.incidentHead', { dish: inc['dish'] ?? '', code: inc['ticketCode'] ?? '' });
  }

  incidentText(inc: Record<string, any>): string {
    const times = Number(inc['timesThisWeek'] ?? 0);
    const direct = inc['directPayOn'] == null ? true : inc['directPayOn'] === true || inc['directPayOn'] === 'true';
    return this.text.tr('RD.incidentText', {
      time: this.time(inc['confirmedAt'] ?? null),
      again: times > 1 ? this.text.tr('RD.incidentAgain') : '',
      direct: direct ? this.text.tr('RD.directPayOn') : ''
    });
  }

  toggle(d: ShiftDish, available: boolean): void {
    this.switching.add(d.id);
    this.subs.add(
      this.api.setDishAvailable(this.rid, this.branchId, d.id, available).subscribe({
        next: () => {
          this.switching.delete(d.id);
          d.available = available;
          d.outUntilMorning = !available;
          this.load(true);
        },
        error: (e) => {
          this.switching.delete(d.id);
          this.text.showError(e);
        }
      })
    );
  }

  /** «تمام، المنيو محدّث»: the shift is confirmed; the screen shows when, as the branch's hub does. */
  confirm(): void {
    if (this.confirming) return;
    this.confirming = true;
    this.subs.add(
      this.api.confirmShift(this.rid, this.branchId).subscribe({
        next: () => {
          this.confirming = false;
          this.text.showDone(this.text.tr('RD.shiftConfirmed'));
          this.load(true);
        },
        error: (e) => {
          this.confirming = false;
          this.text.showError(e);
        }
      })
    );
  }

  later(): void {
    this.location.back();
  }
}
