import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { catchError, firstValueFrom, of } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { ChipBarComponent } from '../ui/lists';
import { SwitchRowComponent } from '../ui/controls';
import { SheetComponent, StaffDialogs } from '../ui/dialogs';
import { P, StaffSession } from '../core/session';
import { OutingKind } from '../core/enums';
import { HOW_CINEMA_FORM, HowItWorksComponent } from '../ui/how-it-works';
import { fmtNum, fmtShortDate, parseAmount, parseDate } from '../core/format';
import { ProductsApi } from '../products/products-api';
import { ApiError } from '../core/staff-http';
import { RichTextComponent, FORM_KIT, FormsApi, ImageEntry, Picked, amountOf, cleanPoints, formDate, imagesToSend, intOf, runFollowUps } from './form-kit';

interface OutingTicket {
  id: number | null;
  type: string;
  description: string;
  price: number | null;
  quantity: number | null;
  discount: number | null;
  serial: boolean;
  active: boolean;
  foreign: number | null;
  min: number | null;
  max: number | null;
  /** Serial tickets: one code per ticket; the backend wants as many codes as AvailableQuantity. */
  codes: string[];
}

/** One weekly schedule (OutingScheduleRequest): days, validity, and time slots. */
interface ScheduleRow {
  days: number[];
  from: Date | null;
  to: Date | null;
  type: number;
  times: [string, string][];
}

const newTicket = (): OutingTicket => ({
  id: null,
  type: '',
  description: '',
  price: null,
  quantity: null,
  discount: null,
  serial: false,
  active: true,
  foreign: null,
  min: null,
  max: null,
  codes: []
});

/** OutingTicketRequest ([FromBody], camelCase). */
export function ticketJson(t: OutingTicket) {
  return {
    ...(t.id != null ? { id: t.id } : {}),
    ticketType: t.type.trim(),
    description: t.description.trim(),
    price: t.price,
    availableQuantity: t.serial && t.id == null ? t.codes.length : t.quantity,
    discountPercentage: t.discount,
    hasSerialNumber: t.serial,
    isActive: t.active,
    excelData: t.serial && t.id == null ? t.codes.map((c) => ({ ticketCode: c })) : []
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Saved weekday rows (OutingScheduleDto) grouped into the schedules they were added as: same dates and same times. */
export function groupSchedules(rows: any[]): any[][] {
  const groups = new Map<string, any[]>();
  for (const s of rows) {
    const day = (d: any) => (d ? String(d).slice(0, 10) : '');
    const key = [day(s.validFrom), day(s.validTo), ...(s.timeSlots ?? []).map((x: any) => `${to24(x.startTime)}-${to24(x.endTime)}`)].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(s);
  }
  return [...groups.values()].map((g) => [...g].sort((a, b) => a.dayOfWeek - b.dayOfWeek));
}

/** A slot time as 24-hour "HH:mm": older schedules were saved as "03:00 PM". */
export function to24(t: string | null | undefined): string {
  const s = (t ?? '').trim();
  if (TIME.test(s)) return s;
  const m = /^(\d{1,2}):(\d{2})\s*([AaPp])\.?[Mm]\.?$/.exec(s);
  if (!m) return s;
  let h = +m[1] % 12;
  if (m[3].toUpperCase() === 'P') h += 12;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/**
 * f-outing-1 … f-outing-5. The outing is created at the end of step 2 (POST AddOutingOnly, hidden), and each later
 * step saves to its own controller: tickets with their add-ons, then schedules. Step 5 checks everything and publishes.
 * Offers and features left the form on 15 Dec 2026.
 * Opened with an id, step 2 updates (PUT UpdateOuting) and the tickets are updated by id.
 */
@Component({
  selector: 'ts-outing-form',
  standalone: true,
  imports: [RichTextComponent, CommonModule, TranslateModule, ...KIT, ...FORM_KIT, ChipBarComponent, SwitchRowComponent, SheetComponent, HowItWorksComponent],
  template: `
    <ts-loading *ngIf="loading"></ts-loading>
    <ts-error *ngIf="loadError" [error]="loadError" (retry)="load()"></ts-error>
    <ts-step-scaffold
      *ngIf="!loading && !loadError"
      [title]="(editing ? (cinema ? 'APP.editCinema' : 'APP.editOuting') : cinema ? 'APP.newCinema' : 'APP.newOuting') | translate"
      [steps]="steps"
      [current]="step"
      [busy]="busy"
      [nextLabel]="nextLabel"
      (back)="step = step - 1"
      (next)="next()"
      (jump)="jump($event)"
    >
      <ts-how-it-works *ngIf="cinema" key="cinema-form" [steps]="howCinemaForm"></ts-how-it-works>
      <!-- 1: data -->
      <ng-container *ngIf="step === 0">
        <ts-form-section [title]="'APP.stepData' | translate" icon="ti ti-info-circle">
          <ts-field name="Name" [label]="(cinema ? 'APP.cinemaName' : 'APP.outingName') | translate" [required]="true" [(value)]="f.name"></ts-field>
          <ts-option-field name="OutingCategoryId" [label]="'APP.category' | translate" source="outingcategories" [(value)]="f.category"></ts-option-field>
          <ts-option-field name="VendorId" *ngIf="!vendor" [label]="'APP.vendor' | translate" source="vendors" [required]="true" [(value)]="f.vendor"></ts-option-field>
          <ts-rich-text [label]="'APP.description' | translate" [required]="true" [(value)]="f.description"></ts-rich-text>
          <ts-field name="TargetAudience" [label]="'APP.targetAudience' | translate" [hint]="'APP.targetAudienceHint' | translate" [required]="true" [(value)]="f.audience"></ts-field>
          <ts-field name="Location" [label]="'APP.place' | translate" [required]="true" [(value)]="f.location"></ts-field>
          <ts-field name="ExternalLink" [label]="'APP.externalLink' | translate" hint="https://" [(value)]="f.link"></ts-field>
        </ts-form-section>
        <!-- OutingType (16 Dec 2026): the customer app asks for a day and a time only for Scheduled (2); a Normal (1) outing
             is an open ticket between its start and end dates, and its schedules are ignored -->
        <ts-form-section [title]="'APP.outingTypeTitle' | translate" [subtitle]="'APP.outingTypeHint' | translate" icon="ti ti-calendar-cog" kind="schedule">
          <button
            type="button"
            class="ts-saved-row ts-type-choice"
            *ngFor="let o of outingTypes"
            [class.is-on]="f.outingType === o.value"
            [attr.aria-pressed]="f.outingType === o.value"
            (click)="f.outingType = o.value"
          >
            <i [class]="f.outingType === o.value ? 'ti ti-circle-check-filled' : 'ti ti-circle'"></i>
            <span class="ts-grow"><strong>{{ o.title | translate }}</strong><small>{{ o.hint | translate }}</small></span>
          </button>
          <div class="ts-two" *ngIf="f.outingType === 1" style="margin-top: 10px">
            <ts-date-field name="StartDate" [label]="'APP.openFrom' | translate" [required]="true" [(value)]="f.start"></ts-date-field>
            <ts-date-field name="EndDate" [label]="'APP.openTo' | translate" [required]="true" [(value)]="f.end"></ts-date-field>
          </div>
        </ts-form-section>
        <ts-form-section [title]="'APP.gatheringPoints' | translate" [subtitle]="'APP.morePoints' | translate" icon="ti ti-map-pin" kind="place">
          <ts-points-editor [(rows)]="points"></ts-points-editor>
        </ts-form-section>
      </ng-container>

      <!-- 2: prices and policies -->
      <ng-container *ngIf="step === 1">
        <ts-form-section [title]="'APP.priceDisplay' | translate" icon="ti ti-tag" kind="money">
          <ts-field name="SavingsRatio" [label]="'APP.savingsRatio' | translate" [number]="true" suffix="%" [hint]="'APP.optional' | translate" [(value)]="f.savings"></ts-field>
          <ts-field name="PriceBefore" [label]="'APP.priceBefore' | translate" [number]="true" [suffix]="'APP.egp' | translate" [hint]="'APP.priceBeforeHint' | translate" [(value)]="f.priceBefore"></ts-field>
        </ts-form-section>
        <ts-form-section [title]="'APP.paymentAndRefund' | translate" icon="ti ti-wallet" kind="money">
          <!-- The deposit is the admins' only (15 Dec 2026): a vendor doesn't see it, and the loaded value is sent back -->
          <ng-container *ngIf="!vendor">
            <ts-field name="depositRate" [label]="'APP.depositRate' | translate" [number]="true" suffix="%" [hint]="'APP.optional' | translate" [(value)]="f.deposit"></ts-field>
            <p class="ts-muted ts-small" style="margin: -4px 0 10px"><i class="ti ti-info-circle"></i> {{ 'APP.depositRateHint' | translate }}</p>
          </ng-container>
          <ts-switch-row [title]="'APP.refundable' | translate" [(value)]="f.refundable"></ts-switch-row>
          <ts-field name="MinimumDaysToRefund" *ngIf="f.refundable" [label]="'APP.refundDaysBefore' | translate" [number]="true" [(value)]="f.refundDays"></ts-field>
          <ts-field name="CancellationPolicy" [label]="'APP.cancellationPolicy' | translate" [lines]="3" [(value)]="f.policy"></ts-field>
        </ts-form-section>
        <ts-form-section [title]="'APP.bookingLimits' | translate" [subtitle]="'APP.bookingLimitsHint' | translate" icon="ti ti-list-check">
          <div class="ts-two">
            <ts-field [label]="'APP.minPerBooking' | translate" [number]="true" [(value)]="f.min"></ts-field>
            <ts-field [label]="'APP.maxPerBooking' | translate" [number]="true" [hint]="'APP.optional' | translate" [(value)]="f.max"></ts-field>
          </div>
        </ts-form-section>
        <ts-form-section [title]="'APP.images' | translate" [subtitle]="'APP.imagesHint' | translate" icon="ti ti-photo" kind="media">
          <ts-images-field [(files)]="images" [existing]="existingImages" [existingIds]="existingImageIds" [(order)]="imageOrder" (removeExisting)="removeImage($event)"></ts-images-field>
        </ts-form-section>
      </ng-container>

      <!-- 3: tickets, then their add-ons -->
      <ts-form-section
        *ngIf="step === 2"
        [title]="'APP.stepTickets' | translate"
        [subtitle]="(cinema ? 'APP.cinemaTicketsHint' : 'APP.ticketsHint') | translate"
        icon="ti ti-ticket"
        kind="money"
        [action]="'APP.ticketPreview' | translate"
        (act)="preview = true"
      >
        <div class="ts-row-box" *ngFor="let t of tickets; let i = index">
          <button type="button" class="ts-row-box__remove" (click)="tickets.splice(i, 1)"><i class="ti ti-trash"></i></button>
          <ts-field [label]="'APP.ticketName' | translate" [hint]="'APP.ticketNameHint' | translate" [required]="true" [(value)]="t.type"></ts-field>
          <ts-field [label]="'APP.description' | translate" [(value)]="t.description"></ts-field>
          <div class="ts-two">
            <ts-field [label]="'APP.price' | translate" [number]="true" [suffix]="'APP.egp' | translate" [required]="true" [value]="t.price == null ? '' : num(t.price)" (valueChange)="t.price = amount($event)"></ts-field>
            <!-- Serial tickets: the count is the number of codes (and can't change after saving) -->
            <ts-info *ngIf="t.serial" [label]="'APP.availableQuantity' | translate" [value]="num(t.id == null ? t.codes.length : (t.quantity ?? 0))"></ts-info>
            <ts-field *ngIf="!t.serial" [label]="'APP.availableQuantity' | translate" [number]="true" [required]="true" [value]="t.quantity ?? ''" (valueChange)="t.quantity = int($event)"></ts-field>
          </div>
          <!-- A cinema: the price here is only the app's booking fee; the ticket itself is paid at the box office -->
          <p *ngIf="cinema" class="ts-muted ts-small" style="margin: -4px 0 10px"><i class="ti ti-info-circle"></i> {{ 'APP.cinemaTicketPriceHint' | translate }}</p>
          <div class="ts-two">
            <ts-field [label]="'APP.discountPercent' | translate" [number]="true" suffix="%" [hint]="'APP.optional' | translate" [value]="t.discount == null ? '' : num(t.discount)" (valueChange)="t.discount = amount($event)"></ts-field>
            <ts-field [label]="'APP.foreignPrice' | translate" [number]="true" [hint]="'APP.optional' | translate" [value]="t.foreign == null ? '' : num(t.foreign)" (valueChange)="t.foreign = amount($event)"></ts-field>
          </div>
          <div class="ts-two">
            <ts-field [label]="'APP.minPerBooking' | translate" [number]="true" [hint]="'APP.optional' | translate" [value]="t.min ?? ''" (valueChange)="t.min = int($event)"></ts-field>
            <ts-field [label]="'APP.maxPerBooking' | translate" [number]="true" [hint]="'APP.optional' | translate" [value]="t.max ?? ''" (valueChange)="t.max = int($event)"></ts-field>
          </div>
          <ts-switch-row
            [title]="'APP.serialNumbers' | translate"
            [subtitle]="(t.id == null ? 'APP.serialNumbersHint' : 'APP.serialFixedHint') | translate"
            [value]="t.serial"
            [disabled]="t.id != null"
            (valueChange)="t.serial = $event"
          ></ts-switch-row>
          <ts-field
            *ngIf="t.serial && t.id == null"
            [label]="'APP.ticketCodes' | translate"
            [hint]="'APP.ticketCodesHint' | translate"
            [lines]="4"
            [value]="t.codes.join('\\n')"
            (valueChange)="t.codes = codes($event)"
          ></ts-field>
          <ts-switch-row [title]="'APP.availableForBooking' | translate" [(value)]="t.active"></ts-switch-row>
        </div>
        <button type="button" class="btn btn-secondary" (click)="tickets.push(newTicket())"><i class="ti ti-plus"></i>{{ 'APP.addTicket' | translate }}</button>
      </ts-form-section>
      <!-- 15 Dec 2026: offers are no longer added; old ones are listed only to delete them -->
      <ng-container *ngIf="step === 2">
        <ts-form-section [title]="'APP.addOns' | translate" [subtitle]="'APP.addOnsHint' | translate" icon="ti ti-square-plus" kind="money">
          <div class="ts-saved-row" *ngFor="let a of savedAddOns">
            <i class="ti ti-circle-check"></i>
            <span class="ts-grow"><strong>{{ a.name }}</strong><small>{{ num(a.price) }} {{ 'APP.egp' | translate }}</small></span>
            <button type="button" class="ts-icon-btn" (click)="deleteSaved('/api/OutingAddOns/DeleteOutingAddOns/', a, a.name)"><i class="ti ti-trash"></i></button>
          </div>
          <div class="ts-row-box" *ngFor="let a of addOns; let i = index">
            <button type="button" class="ts-row-box__remove" (click)="addOns.splice(i, 1)"><i class="ti ti-trash"></i></button>
            <ts-field [label]="'APP.name' | translate" [(value)]="a.name"></ts-field>
            <ts-field [label]="'APP.description' | translate" [(value)]="a.description"></ts-field>
            <ts-field [label]="'APP.price' | translate" [number]="true" [suffix]="'APP.egp' | translate" [(value)]="a.price"></ts-field>
          </div>
          <button type="button" class="btn btn-secondary" (click)="addOns.push({ name: '', description: '', price: '' })"><i class="ti ti-plus"></i>{{ 'APP.addAddOn' | translate }}</button>
        </ts-form-section>
        <ts-form-section *ngIf="savedOffers.length" [title]="'APP.oldOffers' | translate" [subtitle]="'APP.oldOffersHint' | translate" icon="ti ti-speakerphone" kind="money">
          <div class="ts-saved-row" *ngFor="let o of savedOffers">
            <i class="ti ti-circle-check"></i>
            <span class="ts-grow"><strong>{{ o.title }}</strong><small>{{ o.description }}</small></span>
            <button type="button" class="ts-icon-btn" (click)="deleteSaved('/api/OutingOffers/DeleteOutingOffers/', o, o.title)"><i class="ti ti-trash"></i></button>
          </div>
        </ts-form-section>
      </ng-container>

      <!-- 4: schedules -->
      <ts-form-section
        *ngIf="step === 3"
        [title]="'APP.stepSchedules' | translate"
        [subtitle]="savedSchedules.length ? ('APP.savedSchedulesN' | translate: { n: num(scheduleGroups.length) }) : ('APP.schedulesHint' | translate)"
        icon="ti ti-calendar-repeat"
        kind="schedule"
      >
        <!-- An open ticket (Normal) has no schedules: the customer app would ignore them -->
        <ng-container *ngIf="f.outingType === 1">
          <p class="ts-muted"><i class="ti ti-info-circle"></i> {{ 'APP.openTicketNoSchedules' | translate: { from: dateText(f.start), to: dateText(f.end) } }}</p>
          <button type="button" class="btn btn-secondary" (click)="f.outingType = 2"><i class="ti ti-calendar-repeat"></i>{{ 'APP.useSchedulesInstead' | translate }}</button>
        </ng-container>
        <ng-container *ngIf="f.outingType !== 1">
        <!-- Saved: one row per weekday (OutingScheduleDto). The days saved together (same dates and times) are one schedule,
             deleted whole or day by day (15 Dec 2026). -->
        <div class="ts-row-box" *ngFor="let g of scheduleGroups">
          <small class="ts-muted ts-num"><i class="ti ti-calendar"></i> {{ 'APP.scheduleDates' | translate: { from: shortDate(g[0].validFrom), to: shortDate(g[0].validTo) } }}</small>
          <div class="ts-saved-row" *ngFor="let s of g">
            <i class="ti ti-circle-check"></i>
            <span class="ts-grow"><strong>{{ days[s.dayOfWeek % 7] }}</strong><small class="ts-num">{{ slotsOf(s) }}</small></span>
            <button type="button" class="ts-icon-btn" [title]="'edit' | translate" (click)="editSaved(s)"><i class="ti ti-pencil"></i></button>
            <button type="button" class="ts-icon-btn" (click)="deleteSaved('/api/OutingSchedules/DeleteOutingSchedules/', s, days[s.dayOfWeek % 7])"><i class="ti ti-trash"></i></button>
          </div>
          <button type="button" class="btn btn-link ts-danger-ink" (click)="deleteScheduleGroup(g)"><i class="ti ti-trash-x"></i>{{ 'APP.deleteWholeSchedule' | translate }}</button>
        </div>
        <div class="ts-row-box" *ngFor="let s of schedules; let i = index">
          <button type="button" class="ts-row-box__remove" (click)="schedules.splice(i, 1)"><i class="ti ti-trash"></i></button>
          <ts-chipbar [wrap]="true" [items]="dayChips" [selected]="dayKeys(s)" (tap)="toggleDay(s, +$event)"></ts-chipbar>
          <div class="ts-two" style="margin-top: 10px">
            <ts-date-field [label]="'APP.validFrom' | translate" [(value)]="s.from"></ts-date-field>
            <ts-date-field [label]="'APP.validTo' | translate" [(value)]="s.to"></ts-date-field>
          </div>
          <!-- The customer picks one of these times. «مفتوح» (SchedualType 2) left the form on 15 Dec 2026: the customer app
               books both kinds the same way, by picking a slot, so the choice changed nothing. New schedules are type 1. -->
          <p class="ts-muted ts-small" style="margin: 0 0 8px">{{ 'APP.scheduleSlotsHint' | translate }}</p>
          <div class="ts-time-row" *ngFor="let x of s.times; let j = index">
            <ts-field [label]="'APP.start' | translate" type="time" [value]="x[0]" (valueChange)="x[0] = $event"></ts-field>
            <ts-field [label]="'APP.end' | translate" type="time" [value]="x[1]" (valueChange)="x[1] = $event"></ts-field>
            <button type="button" class="ts-icon-btn" (click)="s.times.splice(j, 1)"><i class="ti ti-circle-minus"></i></button>
            <!-- 22:00 → 01:00 runs past midnight -->
            <small class="ts-muted ts-small ts-time-note" *ngIf="endsNextDay(x)"><i class="ti ti-moon"></i> {{ 'APP.endsNextDay' | translate }}</small>
          </div>
          <button type="button" class="btn btn-link" (click)="s.times.push(['09:00', '12:00'])"><i class="ti ti-plus"></i>{{ 'APP.addTime' | translate }}</button>
        </div>
        <button type="button" class="btn btn-secondary" (click)="schedules.push({ days: [], from: null, to: null, type: 1, times: [['09:00', '12:00']] })">
          <i class="ti ti-plus"></i>{{ 'APP.addSchedule' | translate }}
        </button>
        </ng-container>
      </ts-form-section>

      <!-- 5: review -->
      <ts-form-section
        *ngIf="step === 4"
        [title]="'APP.stepReview' | translate"
        [subtitle]="(active ? 'APP.alreadyPublished' : 'APP.reviewThenPublish') | translate"
        icon="ti ti-checklist"
      >
        <div class="ts-check" *ngFor="let c of checks()">
          <i [class]="c.ok ? 'ti ti-circle-check' : 'ti ti-alert-circle'" [style.color]="c.ok ? 'var(--ts-ok-fg)' : 'var(--ts-pend-ink)'"></i>
          <span class="ts-grow">{{ c.label | translate }}</span>
          <ts-pill *ngIf="!c.ok" tone="pending">{{ 'APP.missing' | translate }}</ts-pill>
        </div>
        <button type="button" class="btn btn-secondary" style="margin-top: 8px" (click)="preview = true"><i class="ti ti-ticket"></i>{{ 'APP.ticketPreview' | translate }}</button>
      </ts-form-section>
    </ts-step-scaffold>

    <!-- f-outing-ticket: how the ticket looks in the customer app (the QR is a sample) -->
    <!-- A saved weekday schedule edited in place: its dates, kind and every slot -->
    <ts-sheet [open]="!!editSched" (openChange)="editSched = null" [title]="editSched ? ('APP.editScheduleOf' | translate: { day: days[editSched.dayOfWeek % 7] }) : ''">
      <ng-container *ngIf="editSched">
        <div class="ts-two">
          <ts-date-field [label]="'APP.validFrom' | translate" [(value)]="editSched.from"></ts-date-field>
          <ts-date-field [label]="'APP.validTo' | translate" [(value)]="editSched.to"></ts-date-field>
        </div>
        <!-- The saved kind is sent back as it is -->
        <p class="ts-muted ts-small" style="margin: 0 0 8px">{{ 'APP.scheduleSlotsHint' | translate }}</p>
        <div class="ts-time-row" *ngFor="let x of editSched.times; let j = index">
          <ts-field [label]="'APP.start' | translate" type="time" [value]="x.start" (valueChange)="x.start = $event"></ts-field>
          <ts-field [label]="'APP.end' | translate" type="time" [value]="x.end" (valueChange)="x.end = $event"></ts-field>
          <button type="button" class="ts-icon-btn" (click)="editSched.times.splice(j, 1)"><i class="ti ti-circle-minus"></i></button>
          <small class="ts-muted ts-small ts-time-note" *ngIf="endsNextDay([x.start, x.end])"><i class="ti ti-moon"></i> {{ 'APP.endsNextDay' | translate }}</small>
        </div>
        <button type="button" class="btn btn-link" (click)="editSched.times.push({ id: null, start: '09:00', end: '12:00' })"><i class="ti ti-plus"></i>{{ 'APP.addTime' | translate }}</button>
      </ng-container>
      <div sheet-foot>
        <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="savingSchedule" (click)="saveEdited()">{{ 'APP.save' | translate }}</button>
      </div>
    </ts-sheet>

    <ts-sheet [open]="preview" (openChange)="preview = false" [title]="'APP.ticketPreview' | translate" [footer]="false">
      <p class="ts-muted">{{ 'APP.ticketPreviewHint' | translate }}</p>
      <div class="ts-ticket-preview">
        <h3>{{ f.name || ((cinema ? 'APP.cinemaName' : 'APP.outingName') | translate) }}</h3>
        <p style="color: var(--ts-teal)">{{ tickets[0]?.type || ('APP.ticketName' | translate) }}</p>
        <i class="ti ti-qrcode"></i>
        <small class="ts-num">#0001</small>
        <ts-info [label]="'APP.quantity' | translate" value="2"></ts-info>
        <ts-info *ngIf="tickets[0]?.price != null" [label]="'APP.price' | translate" [value]="num(tickets[0].price) + ' ' + ('APP.egp' | translate)"></ts-info>
      </div>
    </ts-sheet>
  `
})
export class OutingFormComponent implements OnInit {
  private readonly api = inject(FormsApi);
  private readonly products = inject(ProductsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly location = inject(Location);
  private readonly session = inject(StaffSession);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  readonly String = String;
  readonly newTicket = newTicket;
  readonly howCinemaForm = HOW_CINEMA_FORM;
  num = fmtNum;
  amount = parseAmount;
  int = (v: string) => intOf(v);

  editing = false;
  outingId: number | null = null;
  /**
   * OutingKind: 1 when opened from «السينمات» (?kind=1) or the loaded record is a cinema, 0 for a loaded outing, null
   * for a new one from the outings section. Sent as Kind when known (create omits it = outing; update omits it = kept).
   */
  kind: number | null = null;
  step = 0;
  busy = false;
  loading = false;
  loadError: unknown = null;
  active = false;
  preview = false;

  f: any = {
    name: '',
    description: '',
    audience: '',
    location: '',
    link: '',
    category: null as Picked | null,
    vendor: null as Picked | null,
    savings: '',
    priceBefore: '',
    deposit: '',
    refundable: false,
    refundDays: '',
    policy: '',
    min: '1',
    max: '',
    /** OutingType: 2 the customer picks a day and a time from the schedules, 1 an open ticket between start and end. */
    outingType: 2,
    start: null as Date | null,
    end: null as Date | null
  };
  readonly outingTypes = [
    { value: 2, title: 'APP.outingTypeScheduled', hint: 'APP.outingTypeScheduledHint' },
    { value: 1, title: 'APP.outingTypeOpen', hint: 'APP.outingTypeOpenHint' }
  ];
  points: any[] = [];
  images: File[] = [];
  existingImages: string[] = [];
  existingImageIds: number[] = [];
  /** The pictures as arranged with the cover star and the arrows (1 Dec 2026), see arrangedImages. */
  imageOrder: ImageEntry[] = [];
  private removedImageIds: number[] = [];
  /**
   * Feature ids the outing had when loaded. The form no longer picks features (15 Dec 2026): they are sent back as
   * loaded, so UpdateOuting keeps them (it removes only what DeletedFeatureIds lists).
   */
  featureIds = new Set<number>();
  private savedFeatureIds = new Set<number>();
  addOns: any[] = [];
  savedAddOns: any[] = [];
  savedOffers: any[] = [];
  savedSchedules: any[] = [];
  tickets: OutingTicket[] = [newTicket()];
  private originalTicketIds = new Set<number>();
  schedules: ScheduleRow[] = [];
  /** UpdateOuting maps Rating, IsBlocked and ImageUrl and replaces the branches with Branshes: sent back as loaded. */
  private kept: Record<string, unknown> = { Rating: 0, IsBlocked: false, ImageUrl: '' };

  readonly days = ['APP.sun', 'APP.mon', 'APP.tue', 'APP.wed', 'APP.thu', 'APP.fri', 'APP.sat'].map((k) => this.text.tr(k));
  readonly dayChips = this.days.map((d, i) => ({ key: String(i), label: d }));

  get vendor(): boolean {
    return this.session.isVendor;
  }

  get cinema(): boolean {
    return this.kind === OutingKind.cinema;
  }

  get steps(): string[] {
    // 15 Dec 2026: offers and features left the form; the add-ons sit under the tickets
    return ['APP.stepData', 'APP.stepPricesPolicies', 'APP.stepTicketsAddOns', 'APP.stepSchedules', 'APP.stepReview'].map((k) => this.text.tr(k));
  }

  get nextLabel(): string | null {
    if (this.step === 1) return this.text.tr(this.outingId == null ? 'APP.saveAndContinue' : 'APP.updateAndContinue');
    if (this.step === 4) return this.text.tr(this.active ? 'APP.done' : 'APP.publish');
    return null;
  }

  ngOnInit(): void {
    const id = this.route.snapshot.queryParams['id'];
    const kind = this.route.snapshot.queryParams['kind'];
    this.kind = kind == null || kind === '' || isNaN(+kind) ? null : +kind;
    this.outingId = id ? +id : null;
    this.editing = !!this.outingId;
    if (this.outingId) this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = null;
    this.api.get('/api/Outings/GetOutingById/', this.outingId!).subscribe({
      next: (d) => {
        const f = this.f;
        // The saved kind wins over ?kind= (the link only helps while the record doesn't carry it)
        if (d.kind != null) this.kind = +d.kind;
        f.name = d.name ?? '';
        f.description = d.description ?? '';
        f.audience = d.targetAudience ?? '';
        f.location = d.location ?? '';
        f.link = d.externalLink ?? '';
        if (d.outingCategoryId != null) f.category = { id: String(d.outingCategoryId), name: d.outingCategoryName ?? '' };
        if (d.vendorId != null) f.vendor = { id: String(d.vendorId), name: d.vendorName ?? '' };
        f.savings = d.savingsRatio == null ? '' : fmtNum(d.savingsRatio);
        f.priceBefore = d.priceBefore == null ? '' : fmtNum(d.priceBefore);
        f.deposit = d.depositRate == null ? '' : fmtNum(d.depositRate);
        f.refundable = !!d.isRefundable;
        f.refundDays = d.minimumDaysToRefund == null ? '' : String(d.minimumDaysToRefund);
        f.policy = d.cancellationPolicy ?? '';
        // An outing saved before the types were kept (0) is booked like a scheduled one
        f.outingType = d.outingType === 1 ? 1 : 2;
        f.start = parseDate(d.startDate);
        f.end = parseDate(d.endDate);
        this.applyImages(d);
        this.active = !!d.isActive;
        this.savedFeatureIds = new Set((d.features ?? []).map((x: any) => x.id));
        this.featureIds = new Set(this.savedFeatureIds);
        this.kept = { Rating: d.rating ?? 0, IsBlocked: !!d.isBlocked, ImageUrl: d.imageUrl ?? '', Branshes: (d.branshes ?? []).map((b: any) => b.id) };
        this.applySaved(d);
        this.tickets = (d.tickets ?? []).map((t: any) => ({
          ...newTicket(),
          id: t.id,
          type: t.ticketType ?? '',
          description: t.description ?? '',
          price: t.price ?? null,
          quantity: t.availableQuantity ?? null,
          discount: t.discountPercentage ?? null,
          serial: !!t.hasSerialNumber,
          active: t.isActive ?? true
        }));
        this.originalTicketIds = new Set(this.tickets.map((t) => t.id!));
        if (!this.tickets.length) this.tickets = [newTicket()];
        this.api.existingPoints(2, this.outingId!).pipe(catchError(() => of([]))).subscribe((p) => (this.points = p));
        this.loading = false;
      },
      error: (e) => {
        this.loadError = e;
        this.loading = false;
      }
    });
  }

  private applyImages(d: any): void {
    const imgs = (d.images ?? []).filter((x: any) => x.url);
    this.existingImages = imgs.map((x: any) => x.url);
    this.existingImageIds = imgs.map((x: any) => x.id);
  }

  /** The rows already on the server, each with its id so it can be deleted. */
  private applySaved(d: any): void {
    this.savedAddOns = d.addOns ?? [];
    this.savedOffers = d.offers ?? [];
    this.savedSchedules = d.outingSchedules ?? [];
    this.scheduleGroups = groupSchedules(this.savedSchedules);
  }

  /** The saved weekday rows grouped into the schedules they were added as (same dates, same times). */
  scheduleGroups: any[][] = [];

  shortDate(d: string | null | undefined): string {
    return d ? fmtShortDate(d) : '—';
  }

  /** A picked date (the open ticket's start or end) as a short date. */
  dateText(d: Date | null): string {
    return d ? fmtShortDate(formDate(d)) : '—';
  }

  /** Deletes every day of one saved schedule (each day is its own row: DELETE ?id= one by one). */
  async deleteScheduleGroup(group: any[]): Promise<void> {
    const t = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);
    const names = group.map((s) => this.days[s.dayOfWeek % 7]).join('، ');
    const ok = await this.dialogs.confirm({ title: t('APP.deleteWholeSchedule'), message: t('APP.deleteWholeScheduleQ', { days: names }), confirm: t('APP.delete'), danger: true });
    if (!ok) return;
    try {
      for (const s of group) await firstValueFrom(this.api.delete('/api/OutingSchedules/DeleteOutingSchedules/', s.id));
    } catch (e) {
      this.text.showError(e);
    }
    await this.reloadSaved().catch(() => undefined);
  }

  private async reloadSaved(): Promise<void> {
    this.applySaved(await firstValueFrom(this.api.get('/api/Outings/GetOutingById/', this.outingId!)));
  }

  /** The saved schedule being edited (a copy; nothing changes until it is saved). */
  editSched: { id: number; dayOfWeek: number; from: Date | null; to: Date | null; type: number; times: { id: number | null; start: string; end: string }[] } | null = null;
  savingSchedule = false;

  editSaved(s: any): void {
    this.editSched = {
      id: s.id,
      dayOfWeek: s.dayOfWeek,
      from: s.validFrom ? parseDate(s.validFrom) : null,
      to: s.validTo ? parseDate(s.validTo) : null,
      type: s.schedualType ?? 1,
      times: (s.timeSlots ?? []).map((x: any) => ({ id: x.id, start: to24(x.startTime), end: to24(x.endTime) }))
    };
  }

  async saveEdited(): Promise<void> {
    const e = this.editSched;
    if (!e || this.outingId == null) return;
    if (!e.times.length || e.times.some((x) => !TIME.test(x.start) || !TIME.test(x.end) || x.start === x.end)) {
      this.text.showError(this.text.tr('APP.scheduleTimesInvalid'));
      return;
    }
    this.savingSchedule = true;
    try {
      await firstValueFrom(
        this.api.updateSchedule(this.outingId, e.id, {
          validFrom: e.from ? formDate(e.from) : null,
          validTo: e.to ? formDate(e.to) : null,
          schedualType: e.type,
          times: e.times.map((x) => ({ id: x.id, startTime: x.start, endTime: x.end }))
        })
      );
      this.editSched = null;
      await this.reloadSaved();
    } catch (err) {
      this.text.showError(err);
    } finally {
      this.savingSchedule = false;
    }
  }

  async deleteSaved(path: string, row: any, label: string): Promise<void> {
    const t = (k: string) => this.text.tr(k);
    if (!(await this.dialogs.confirm({ title: t('APP.delete'), message: label, confirm: t('APP.delete'), danger: true }))) return;
    try {
      await firstValueFrom(this.api.delete(path, row.id));
      await this.reloadSaved();
    } catch (e) {
      this.text.showError(e);
    }
  }

  removeImage(i: number): void {
    this.removedImageIds.push(this.existingImageIds[i]);
    this.existingImages = this.existingImages.filter((_, j) => j !== i);
    this.existingImageIds = this.existingImageIds.filter((_, j) => j !== i);
  }

  dayKeys(s: ScheduleRow): string[] {
    return s.days.map(String);
  }

  toggleDay(s: ScheduleRow, d: number): void {
    s.days = s.days.includes(d) ? s.days.filter((x) => x !== d) : [...s.days, d];
  }

  slotsOf(s: any): string {
    return (s.timeSlots ?? []).map((x: any) => `${x.startTime}–${x.endTime}`).join('  ');
  }

  codes(v: string): string[] {
    return v
      .split(/[\n,]/)
      .map((c) => c.trim())
      .filter((c) => !!c);
  }

  checks() {
    return [
      { label: 'APP.stepData', ok: !!this.f.name.trim() },
      { label: 'APP.images', ok: this.images.length > 0 || this.existingImages.length > 0 },
      { label: 'APP.stepTickets', ok: this.tickets.some((t) => t.id != null) },
      this.f.outingType === 1
        ? { label: 'APP.openTicketDates', ok: !!this.f.start && !!this.f.end }
        : { label: 'APP.stepSchedules', ok: this.savedSchedules.length > 0 },
      { label: 'APP.gatheringPoints', ok: this.points.some((p) => (p.name ?? '').trim()) }
    ];
  }

  /** The slot ends the next day (its end is before its start). */
  endsNextDay(x: [string, string]): boolean {
    return TIME.test(x[0]) && TIME.test(x[1]) && x[1] < x[0];
  }

  private validate(step = this.step): string | null {
    const f = this.f;
    if (step === 0 && [f.name, f.description, f.audience, f.location].some((v) => !String(v).trim())) return 'APP.fillRequired';
    if (step === 0 && !this.vendor && !f.vendor) return 'APP.chooseVendor';
    if (step === 0 && f.outingType === 1 && (!f.start || !f.end)) return 'APP.openTicketDatesRequired';
    if (step === 0 && f.outingType === 1 && f.end < f.start) return 'APP.couponEndBeforeStart';
    if (step === 1 && !this.images.length && !this.existingImages.length) return 'APP.imageRequired';
    // No features are picked any more (15 Dec 2026): OutingRequest.Features defaults to [] on the server
    if (step === 2 && (!this.tickets.length || this.tickets.some((t) => !t.type.trim() || t.price == null))) return 'APP.ticketsRequired';
    if (step === 2 && this.tickets.some((t) => (t.serial && t.id == null ? !t.codes.length : t.quantity == null))) return 'APP.ticketsRequired';
    if (step === 3 && f.outingType === 1) return null;
    if (step === 3 && this.schedules.some((s) => !s.days.length || !s.times.length || !s.from || !s.to)) return 'APP.scheduleDaysRequired';
    // An end before the start runs past midnight (22:00 → 01:00); only the same time twice is no slot
    if (step === 3 && this.schedules.some((s) => s.times.some((x) => !TIME.test(x[0]) || !TIME.test(x[1]) || x[0] === x[1]))) return 'APP.scheduleTimesInvalid';
    return null;
  }

  /** Every step saves its own part, so the bar only jumps back, or forward one step through Next. */
  jump(i: number): void {
    if (i < this.step) this.step = i;
    else if (i === this.step + 1) this.next();
  }

  /** Saves what the current step owns, then moves on. Each save is idempotent for its step. */
  async next(): Promise<void> {
    const error = this.validate();
    if (error) return this.text.showError(this.text.tr(error));
    this.busy = true;
    try {
      switch (this.step) {
        case 1:
          await this.saveOuting();
          break;
        case 2:
          await this.saveTickets();
          await this.saveAddOns();
          break;
        case 3:
          await this.saveSchedules();
          break;
        case 4: {
          const missing = !this.tickets.some((t) => t.id != null) || (this.f.outingType === 1 ? !this.f.start || !this.f.end : !this.savedSchedules.length);
          if (!this.active && missing) {
            const ok = await this.dialogs.confirm({
              title: this.text.tr('APP.publish'),
              message: this.text.tr('APP.publishIncompleteQ'),
              confirm: this.text.tr('APP.publish')
            });
            if (!ok) return;
          }
          let done = 'APP.productSaved';
          if (!this.active) {
            try {
              await firstValueFrom(this.products.setActive(2, this.outingId!, true));
            } catch (e) {
              // A vendor's new or changed outing waits for the admins: everything is saved, it only isn't live yet
              if (!(e instanceof ApiError && e.code === 'FORBIDDEN_SCOPE')) throw e;
              done = 'APP.savedPendingApproval';
            }
          }
          this.text.showDone(this.text.tr(done));
          this.location.back();
          return;
        }
      }
      this.step++;
    } catch (e) {
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  private async saveOuting(): Promise<void> {
    const f = this.f;
    const pictures = imagesToSend(this.imageOrder, this.existingImageIds, this.existingImages, this.images);
    const body: Record<string, unknown> = {
      ...this.kept,
      ...(this.outingId != null ? { Id: this.outingId } : {}),
      // 0 outing, 1 cinema; left out when unknown (a new outing is created as 0, an update keeps the saved kind)
      ...(this.kind != null ? { Kind: this.kind } : {}),
      Name: f.name.trim(),
      Description: f.description.trim(),
      TargetAudience: f.audience.trim(),
      Location: f.location.trim(),
      OutingCategoryId: f.category?.id ?? null,
      ...(!this.vendor ? { VendorId: f.vendor?.id } : {}),
      ExternalLink: f.link.trim(),
      // Sent every time so an edit never falls back to the saved type; a scheduled outing keeps its loaded dates
      OutingType: f.outingType,
      StartDate: f.start ? formDate(f.start) : null,
      EndDate: f.end ? formDate(f.end) : null,
      // Created hidden: it is published from the review step once tickets and schedules exist
      IsActive: this.outingId == null ? false : this.active,
      SavingsRatio: amountOf(f.savings),
      PriceBefore: amountOf(f.priceBefore),
      depositRate: amountOf(f.deposit),
      IsRefundable: f.refundable,
      MinimumDaysToRefund: f.refundable ? intOf(f.refundDays) : null,
      CancellationPolicy: f.policy.trim(),
      UploadedImages: pictures.files,
      ...(this.outingId != null ? { ImagesOrder: pictures.order } : {}),
      Features: [...this.featureIds],
      ...(this.outingId != null ? { DeletedImageIds: this.removedImageIds, DeletedFeatureIds: [...this.savedFeatureIds].filter((x) => !this.featureIds.has(x)) } : {})
    };
    if (this.outingId == null) {
      this.outingId = +(await firstValueFrom(this.api.postForm('/api/Outings/AddOutingOnly/', body)));
    } else {
      await firstValueFrom(this.api.postForm('/api/Outings/UpdateOuting/', body, true));
      this.removedImageIds = [];
    }
    this.savedFeatureIds = new Set(this.featureIds);
    // The new images are on the server now: a retry of this step must not upload them again
    this.images = [];
    this.imageOrder = [];
    const saved = await firstValueFrom(this.api.get('/api/Outings/GetOutingById/', this.outingId!));
    this.applyImages(saved);
    this.kept = { ...this.kept, ImageUrl: saved.imageUrl ?? '', Branshes: (saved.branshes ?? []).map((b: any) => b.id) };
    const id = this.outingId!;
    const t = (k: string) => this.text.tr(k);
    const failed = await runFollowUps([
      [t('APP.gatheringPoints'), () => this.api.gatheringPoints(2, id, cleanPoints(this.points))],
      [t('APP.bookingRule'), () => this.api.bookingRule(2, id, intOf(f.min) ?? 1, intOf(f.max))]
    ]);
    if (failed.length) this.text.showError(this.text.tr('APP.savedExcept', { n: failed.join('، ') }));
  }

  /** The add-ons leave the form as soon as they are saved, so pressing Next again sends only what is still unsaved. */
  private async saveAddOns(): Promise<void> {
    const id = this.outingId!;
    const newAddOns = this.addOns.filter((a) => (a.name ?? '').trim());
    if (newAddOns.length) {
      await firstValueFrom(
        this.api.postJson('/api/OutingAddOns/AddOutingAddOns/', {
          outingId: id,
          addOns: newAddOns.map((a) => ({ name: a.name.trim(), description: (a.description ?? '').trim(), price: parseAmount(a.price), outingId: id }))
        })
      );
      this.addOns = [];
      await this.reloadSaved();
    }
  }

  /** Each call updates the state as soon as it succeeds, so a retry after a failure repeats nothing. */
  private async saveTickets(): Promise<void> {
    const id = this.outingId!;
    const kept = new Set(this.tickets.filter((t) => t.id != null).map((t) => t.id!));
    for (const removed of [...this.originalTicketIds].filter((x) => !kept.has(x))) {
      await firstValueFrom(this.api.deleteOutingTicket(removed));
      this.originalTicketIds.delete(removed);
    }
    const existing = this.tickets.filter((t) => t.id != null);
    if (existing.length) {
      await firstValueFrom(this.api.postJson('/api/OutingTickets/UpdateListOutingTicket/', { outingId: id, tickets: existing.map(ticketJson) }, true));
    }
    const added = this.tickets.filter((t) => t.id == null);
    let addedIds: number[] = [];
    if (added.length) {
      const ids = ((await firstValueFrom(this.api.postJson('/api/OutingTickets/AddOutingTickets', { outingId: id, tickets: added.map(ticketJson) }))) ?? []) as number[];
      addedIds = ids.map((x) => +x);
      let i = 0;
      // A new ticket takes the id AddOutingTickets returned (same order)
      this.tickets = this.tickets.map((t) => (t.id == null && i < ids.length ? { ...t, id: +ids[i++], quantity: t.serial ? t.codes.length : t.quantity } : t));
      this.originalTicketIds = new Set(this.tickets.filter((t) => t.id != null).map((t) => t.id!));
    }
    // Per-ticket foreign price and limits (StaffItemType 5)
    const tr = (k: string) => this.text.tr(k);
    const failed = await runFollowUps(
      this.tickets
        .filter((t) => t.id != null)
        .flatMap((t) => [
          ...(t.foreign != null ? [[tr('APP.foreignPrice'), () => this.api.foreignPrice(5, t.id!, t.foreign!, null)] as [string, any]] : []),
          ...(t.min != null || t.max != null ? [[tr('APP.bookingRule'), () => this.api.bookingRule(5, t.id!, t.min ?? 1, t.max)] as [string, any]] : [])
        ])
        .concat(this.cinemaCommissions(addedIds))
    );
    if (failed.length) this.text.showError(this.text.tr('APP.savedExcept', { n: [...new Set(failed)].join('، ') }));
  }

  /**
   * A cinema's ticket price is only the app's booking fee, all of it Trips': each new ticket starts with a 100%
   * commission (ItemType.OutingTicket = 5, percentage). Admins with Financial.Edit only; it can be changed later from
   * the cinema's page. Tickets saved before keep whatever commission they have.
   */
  private cinemaCommissions(ticketIds: number[]): [string, () => any][] {
    if (!this.cinema || this.vendor || !this.session.can(P.financialEdit)) return [];
    const label = this.text.tr('APP.commission');
    return ticketIds.map(
      (itemId) =>
        [label, () => this.products.saveCommission({ itemId, itemType: 5, pricingModel: 1, tripsCommissionValue: 100, companyNetPrice: null })] as [string, () => any]
    );
  }

  private async saveSchedules(): Promise<void> {
    if (!this.schedules.length || this.f.outingType === 1) return;
    const id = this.outingId!;
    await firstValueFrom(
      this.api.postJson('/api/OutingSchedules/AddOutingSchedules', {
        outingId: id,
        schedules: this.schedules.map((s) => ({
          outingId: id,
          dayOfWeek: [...s.days].sort(),
          validFrom: s.from ? formDate(s.from) : null,
          validTo: s.to ? formDate(s.to) : null,
          schedualType: s.type,
          times: s.times.map((t) => ({ startTime: t[0], endTime: t[1] }))
        }))
      })
    );
    this.schedules = [];
    await this.reloadSaved();
  }
}

export { parseDate };
