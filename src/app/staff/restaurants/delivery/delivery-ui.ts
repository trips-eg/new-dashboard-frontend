import { ChangeDetectionStrategy, Component, Directive, EventEmitter, Input, OnDestroy, Output, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { StaffText, TagComponent, PillComponent, IconTileComponent } from '../../ui/kit';
import { SheetComponent } from '../../ui/dialogs';
import { StaffSession } from '../../core/session';
import { fmtDay, fmtNum, fmtTime, parseDate } from '../../core/format';
import { Tone } from '../../core/enums';
import { restaurantsBase } from '../restaurants-api';
import { Branch, BranchMarket, DeliveryApi, DeliveryOrder, OrderStatus } from './delivery-api';

/**
 * The pieces the delivery screens share (Trips Partners' delivery_widgets.dart, 10 Dec 2026): a step card, a row
 * with a chevron, a tinted note, a copyable value, an order's state, a branch picker, and the words of days and times.
 */

// ---------------- paths, money, times ----------------

/** Where a restaurant's delivery screens hang: /a/products/restaurants/{id}/… (a vendor: /v/products/…). */
export function rdPath(vendor: boolean, rid: number, path = ''): string {
  return `${restaurantsBase(vendor)}/${rid}${path ? '/' + path : ''}`;
}

/** «545 ج.م» / «545 ر.س» by the branch's market or the order's currency. */
export function rdMoney(v: number | null | undefined, arabic: boolean, market?: BranchMarket | string | null): string {
  const saudi = market === 'SaudiArabia' || market === 'SAR';
  const unit = saudi ? (arabic ? 'ر.س' : 'SAR') : arabic ? 'ج.م' : 'EGP';
  return `${fmtNum(v ?? 0)} ${unit}`;
}

/** «من 14 دقيقة» / «النهارده 1:10». */
export function rdAgo(text: StaffText, at: string | null | undefined): string {
  const d = parseDate(at ?? null);
  if (!d) return '';
  const m = Math.floor((Date.now() - d.getTime()) / 60000);
  if (m < 1) return text.tr('RD.justNow');
  if (m < 60) return text.tr('RD.minutesAgo', { n: m });
  return text.tr('RD.todayAt', { time: fmtTime(d, text.arabic) });
}

/**
 * «معاد التسليم» (28 Dec 2026): the time the customer picked, with its day when that isn't today; else «في أقرب وقت» with
 * the window the customer was told.
 */
export function rdDeliveryWhen(text: StaffText, o: { isPickup?: boolean; wantedAt: string | null; expectedFrom: string | null; expectedTo: string | null }): string {
  const at = parseDate(o.wantedAt);
  if (at) {
    const time = fmtTime(at, text.arabic);
    return at.toDateString() === new Date().toDateString() ? time : `${fmtDay(at, text.arabic)} · ${time}`;
  }
  // a pickup «أول ما يجهز»: when it should be ready (30 Dec 2026)
  if (o.isPickup) return o.expectedFrom ? text.tr('RD.readyAbout', { time: fmtTime(o.expectedFrom, text.arabic) }) : text.tr('RD.asSoonAsReady');
  const soon = text.tr('RD.deliverSoon');
  if (!o.expectedFrom || !o.expectedTo) return soon;
  return `${soon} · ${text.tr('RD.expectedBetween', { from: fmtTime(o.expectedFrom, text.arabic), to: fmtTime(o.expectedTo, text.arabic) })}`;
}

/** The day names of the app's hours (0 = Saturday). */
export function dayNames(text: StaffText): string[] {
  return ['RD.sat', 'RD.sun', 'RD.mon', 'RD.tue', 'RD.wed', 'RD.thu', 'RD.fri'].map((k) => text.tr(k));
}

/** «السبت – الخميس», «الجمعة», «السبت، الاتنين». */
export function daysLabel(text: StaffText, days: number[]): string {
  const names = dayNames(text);
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (!d.length) return '—';
  if (d.length === 7) return text.tr('RD.everyDay');
  const run = d[d.length - 1] - d[0] + 1 === d.length;
  if (run && d.length > 2) return `${names[d[0]]} – ${names[d[d.length - 1]]}`;
  return d.map((x) => names[x]).join('، ');
}

export const ORDER_STATUS_KEY: Record<OrderStatus, string> = {
  New: 'RD.stNew',
  MissingItem: 'RD.stMissing',
  Preparing: 'RD.stPreparing',
  Ready: 'RD.stReady',
  WithCourier: 'RD.stCourier',
  Completed: 'RD.stDone',
  Cancelled: 'RD.stCancelled',
  NoShow: 'RD.stNoShow',
  Refunded: 'RD.stRefunded'
};

export const ORDER_STATUS_TONE: Record<OrderStatus, Tone> = {
  New: 'info',
  MissingItem: 'danger',
  Preparing: 'pending',
  Ready: 'ok',
  WithCourier: 'gold',
  Completed: 'done',
  Cancelled: 'cancelled',
  NoShow: 'cancelled',
  Refunded: 'neutral'
};

/** Saves a file the server made (or one made here) under [name]. */
export function saveBlob(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Copies [value] and says so. */
export function copyText(text: StaffText, value: string): void {
  const done = () => text.showDone(text.tr('RD.copied'));
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(value).then(done, () => fallbackCopy(value) && done());
  else if (fallbackCopy(value)) done();
}

function fallbackCopy(value: string): boolean {
  const t = document.createElement('textarea');
  t.value = value;
  t.style.position = 'fixed';
  t.style.opacity = '0';
  document.body.appendChild(t);
  t.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  t.remove();
  return ok;
}

// ---------------- a screen of one restaurant ----------------

/**
 * What every delivery screen of one restaurant needs: its id (and branch / order from the path), whether a vendor
 * opened it, the restaurant's name for the subtitle, and the paths of the other screens.
 */
@Directive()
export abstract class RdScreen implements OnDestroy {
  protected readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);
  protected readonly session = inject(StaffSession);
  protected readonly text = inject(StaffText);
  protected readonly api = inject(DeliveryApi);
  protected readonly subs = new Subscription();

  readonly rid = +(this.route.snapshot.paramMap.get('id') ?? 0);
  readonly branchId = +(this.route.snapshot.paramMap.get('branch') ?? 0);
  readonly orderId = +(this.route.snapshot.paramMap.get('order') ?? 0);
  /** The restaurant's name, for the app bar's subtitle. */
  restaurantName = '';
  num = fmtNum;

  constructor() {
    if (this.rid) this.subs.add(this.api.restaurant(this.rid).subscribe((r) => (this.restaurantName = r?.name ?? '')));
  }

  get vendor(): boolean {
    return this.session.isVendor;
  }

  /** /a/products/restaurants/{id}/{path}. */
  path(p = ''): string {
    return rdPath(this.vendor, this.rid, p);
  }

  go(p: string, state?: Record<string, unknown>): void {
    this.router.navigateByUrl(this.path(p), state ? { state } : undefined);
  }

  money(v: number | null | undefined, market?: BranchMarket | string | null): string {
    return rdMoney(v, this.text.arabic, market);
  }

  wantedTime(o: DeliveryOrder): string {
    return rdDeliveryWhen(this.text, o);
  }

  ago(at: string | null | undefined): string {
    return rdAgo(this.text, at);
  }

  /** "subtitle · subtitle" without the empty ones. */
  join(...parts: (string | null | undefined)[]): string {
    return parts.filter((p) => !!p && String(p).trim()).join(' · ');
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }
}

// ---------------- pieces ----------------

/** StepCard: a card with a tinted icon, a title and a line under it, then its content. */
@Component({
  selector: 'ts-rd-step',
  standalone: true,
  imports: [CommonModule, IconTileComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ts-section ts-rd-step" [style.border-top-color]="color">
      <div class="ts-rd-step__head">
        <ts-icon-tile [icon]="icon" [color]="color" [bg]="bg" [size]="38"></ts-icon-tile>
        <div class="ts-rd-step__title">
          <h2>{{ title }}</h2>
          <p *ngIf="subtitle">{{ subtitle }}</p>
        </div>
        <ng-content select="[step-action]"></ng-content>
      </div>
      <div class="ts-rd-step__body"><ng-content></ng-content></div>
    </section>
  `
})
export class RdStepComponent {
  @Input() icon = 'ti ti-circle';
  @Input() color = 'var(--ts-navy)';
  @Input() bg = 'var(--ts-selected)';
  @Input() title = '';
  @Input() subtitle?: string | null;
}

/** ChevronRow: a bordered row that opens something: icon, title (with an optional tag), a hint and a chevron. */
@Component({
  selector: 'ts-rd-row',
  standalone: true,
  imports: [CommonModule, TagComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="ts-rd-row" [class.is-highlight]="highlight" [style.--rd-color]="color" [disabled]="disabled" (click)="tap.emit()">
      <i [class]="icon" class="ts-rd-row__icon" aria-hidden="true"></i>
      <span class="ts-rd-row__main">
        <span class="ts-rd-row__title">
          <strong>{{ title }}</strong>
          <ts-tag *ngIf="tag" tone="ok">{{ tag }}</ts-tag>
          <ng-content select="[row-badge]"></ng-content>
        </span>
        <small *ngIf="hint">{{ hint }}</small>
      </span>
      <i class="ti ti-chevron-left ts-chev" aria-hidden="true"></i>
    </button>
  `
})
export class RdRowComponent {
  @Input() icon = 'ti ti-circle';
  @Input() title = '';
  @Input() hint?: string | null;
  @Input() tag?: string | null;
  @Input() color = 'var(--ts-navy)';
  @Input() highlight = false;
  @Input() disabled = false;
  @Output() tap = new EventEmitter<void>();
}

/** NoteBox: a tinted note (yellow: watch out, blue: good to know, green: done, red: something's wrong). */
@Component({
  selector: 'ts-rd-note',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ng-template #body>
      <i [class]="icon || defaultIcon" aria-hidden="true"></i>
      <span class="ts-rd-note__text"><strong *ngIf="bold">{{ bold }} </strong><ng-content></ng-content></span>
      <ng-container *ngIf="action">
        <strong class="ts-rd-note__action">{{ action }}</strong>
        <i class="ti ti-chevron-left ts-rd-note__go" aria-hidden="true"></i>
      </ng-container>
    </ng-template>
    <button *ngIf="action; else still" type="button" class="ts-rd-note ts-rd-note--link ts-rd-note--{{ tone }}" (click)="tap.emit()">
      <ng-container *ngTemplateOutlet="body"></ng-container>
    </button>
    <ng-template #still>
      <div class="ts-rd-note ts-rd-note--{{ tone }}"><ng-container *ngTemplateOutlet="body"></ng-container></div>
    </ng-template>
  `
})
export class RdNoteComponent {
  @Input() tone: 'info' | 'pending' | 'ok' | 'danger' | 'neutral' = 'info';
  @Input() icon?: string | null;
  @Input() bold?: string | null;
  /** A link at the end of the note (17 Dec 2026): the whole note becomes a button that emits (tap). */
  @Input() action?: string | null;
  @Output() tap = new EventEmitter<void>();
  get defaultIcon(): string {
    return { info: 'ti ti-info-circle', pending: 'ti ti-alert-triangle', ok: 'ti ti-check', danger: 'ti ti-alert-circle', neutral: 'ti ti-info-circle' }[this.tone];
  }
}

/** CopyBox: a value with a copy button (usernames, passwords, ticket codes). */
@Component({
  selector: 'ts-rd-copy',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="ts-rd-copy" (click)="copy()" [attr.aria-label]="value">
      <i [class]="icon" aria-hidden="true"></i>
      <bdi dir="ltr">{{ value }}</bdi>
      <i class="ti ti-copy ts-rd-copy__btn" aria-hidden="true"></i>
    </button>
  `
})
export class RdCopyComponent {
  private readonly text = inject(StaffText);
  @Input() value = '';
  @Input() icon = 'ti ti-user';
  copy(): void {
    copyText(this.text, this.value);
  }
}

/** An order's state as a pill. */
@Component({
  selector: 'ts-rd-status',
  standalone: true,
  imports: [TranslateModule, PillComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ts-pill [tone]="tone">{{ label | translate }}</ts-pill>`
})
export class RdStatusComponent {
  @Input() status: OrderStatus = 'New';
  get tone(): Tone {
    return ORDER_STATUS_TONE[this.status];
  }
  get label(): string {
    return ORDER_STATUS_KEY[this.status];
  }
}

/** A small check or cross line («كل حساب يقدر»). */
@Component({
  selector: 'ts-rd-can',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-rd-can">
      <i [class]="icon" aria-hidden="true"></i>
      <span>{{ text }}</span>
      <i class="ti" [class.ti-check]="can" [class.ti-x]="!can" [class.is-yes]="can" [class.is-no]="!can" aria-hidden="true"></i>
    </div>
  `
})
export class RdCanComponent {
  @Input() text = '';
  @Input() icon = 'ti ti-circle';
  @Input() can = true;
}

/** The «جديد» tag of the new rows. */
@Component({
  selector: 'ts-rd-new',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="ts-rd-new">{{ 'RD.new' | translate }}</span>`
})
export class RdNewTagComponent {}

/** A time of day ("HH:mm") with its label. */
@Component({
  selector: 'ts-rd-time',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <label class="ts-field">
      <span>{{ label }}</span>
      <input type="time" class="form-control" dir="ltr" [ngModel]="value" (ngModelChange)="valueChange.emit($event)" />
    </label>
  `
})
export class RdTimeComponent {
  @Input() label = '';
  @Input() value = '';
  @Output() valueChange = new EventEmitter<string>();
}

/**
 * «اختار الفرع»: the restaurant's branches in a sheet (one branch is picked at once). [screen] set → opens that branch
 * screen; else emits the branch.
 */
@Component({
  selector: 'ts-rd-branch-sheet',
  standalone: true,
  imports: [CommonModule, TranslateModule, SheetComponent],
  template: `
    <ts-sheet [open]="true" [footer]="false" [title]="title || ('RD.pickBranch' | translate)" (openChange)="closed.emit()">
      <div *ngIf="loading" class="ts-loading"><i class="pi pi-spin pi-spinner"></i></div>
      <p *ngIf="!loading && !branches.length" class="ts-muted">{{ 'RD.noBranchesYet' | translate }}</p>
      <div class="ts-picker-list">
        <button type="button" class="ts-picker-row" *ngFor="let b of branches" (click)="pick(b)">
          <strong><i class="ti ti-building-store" style="color: var(--ts-accent-text)"></i> {{ b.name }}</strong>
          <small>{{ place(b) }}</small>
        </button>
      </div>
    </ts-sheet>
  `
})
export class RdBranchSheetComponent {
  private readonly api = inject(DeliveryApi);
  private readonly text = inject(StaffText);
  private readonly router = inject(Router);
  private readonly session = inject(StaffSession);
  @Input({ required: true }) restaurantId!: number;
  @Input() title?: string | null;
  /** The branch screen to open ('delivery', 'settings', 'shift', …); empty: emit the branch. */
  @Input() screen = '';
  @Output() picked = new EventEmitter<Branch>();
  @Output() closed = new EventEmitter<void>();
  branches: Branch[] = [];
  loading = true;

  ngOnInit(): void {
    this.api.branches(this.restaurantId).subscribe({
      next: (list) => {
        this.loading = false;
        this.branches = list;
        if (list.length === 1) this.pick(list[0]);
        else if (!list.length) this.text.showError(this.text.tr('RD.noBranchesYet'));
      },
      error: (e) => {
        this.loading = false;
        this.text.showError(e);
        this.closed.emit();
      }
    });
  }

  place(b: Branch): string {
    return [b.area, b.market === 'SaudiArabia' ? this.text.tr('RD.saudi') : null].filter(Boolean).join(' · ');
  }

  pick(b: Branch): void {
    if (this.screen) this.router.navigateByUrl(rdPath(this.session.isVendor, this.restaurantId, `branches/${b.id}/${this.screen}`));
    else this.picked.emit(b);
    this.closed.emit();
  }
}

export const RD_UI = [
  RdStepComponent,
  RdRowComponent,
  RdNoteComponent,
  RdCopyComponent,
  RdStatusComponent,
  RdCanComponent,
  RdNewTagComponent,
  RdTimeComponent,
  RdBranchSheetComponent
] as const;
