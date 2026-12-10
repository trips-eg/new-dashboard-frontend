import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Subject, catchError, debounceTime, of, switchMap } from 'rxjs';
import { KIT } from '../../ui/kit';
import { LISTS } from '../../ui/lists';
import { CONTROLS } from '../../ui/controls';
import { SheetComponent, StaffDialogs } from '../../ui/dialogs';
import { FieldComponent } from '../../forms/form-kit';
import { fmtNum, latinDigits, parseAmount } from '../../core/format';
import { AreaFound, Branch, BranchDelivery, BranchMarket, BranchZone, ZoneMode } from './delivery-api';
import { RD_UI, RdScreen } from './delivery-ui';
import { MapAreaFound, MapCorner, MapPoint, MapShape, RdZonesMapComponent, circleShape, findAreaOnMap, insertCorner, pairOf } from './zones-map.component';

/** A zone on this screen, with the text of its number fields as typed. */
interface EditZone extends BranchZone {
  feeText: string;
  minText: string;
  maxText: string;
  /** Keeps a card's fields while the list changes. */
  uid: number;
}

/** The colours of the areas on the map and their cards (main, aqua, lilac, pink, mint, sun). */
const COLORS = ['#e8740f', '#0ea5b7', '#8b5cf6', '#ec4899', '#10b981', '#b45309'];
const AQUA = '#0ea5b7';

let uids = 0;

function editZone(z: BranchZone): EditZone {
  return { ...z, feeText: fmtPlain(z.fee), minText: String(z.etaMin), maxText: String(z.etaMax), uid: ++uids };
}

/** 15 → «15», 12.5 → «12.5» (no separators: the field's own text). */
function fmtPlain(v: number): string {
  return Number.isInteger(v) ? String(v) : String(+v.toFixed(2));
}

const whole = (v: string): number | null => {
  const n = parseInt(latinDigits((v ?? '').trim()), 10);
  return isNaN(n) ? null : n;
};

/** What was typed, when the search has no area by that very name (so it can be added as a new one); null otherwise. */
export function typedArea(typed: string, found: AreaFound[]): string | null {
  const name = (typed ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100) return null;
  return found.some((a) => a.name.trim() === name) ? null : name;
}

/** A wrong area, as the backend would refuse it (branchZonesError); null when all are fine. Returns an i18n key. */
export function branchZonesError(d: BranchDelivery): string | null {
  const zones = zonesOf(d, d.mode);
  const seen = new Set<string>();
  for (const z of zones) {
    const name = z.name.trim();
    if (d.mode === 'areas' && (name.length < 2 || seen.has(name))) return 'RD.errZoneName';
    seen.add(name);
    if (d.mode === 'circles' && z.toKm <= z.fromKm) return 'RD.errRing';
    if (d.mode === 'drawn' && z.polygon.length < 3) return 'RD.errDrawn';
    if (z.fee < 0 || z.fee > 5000) return 'RD.rsZoneFeeRange';
    if (z.etaMin < 5 || z.etaMax > 300 || z.etaMax < z.etaMin) return 'RD.rsZoneEtaRange';
  }
  if (d.enabled && !zones.some((z) => z.isActive)) return 'RD.rsZonesNeeded';
  return null;
}

function zonesOf<T extends BranchZone>(d: { areas: T[]; circles: T[]; drawn: T[] }, mode: ZoneMode): T[] {
  return mode === 'circles' ? d.circles : mode === 'drawn' ? d.drawn : d.areas;
}

type Look = { name: string; state: 'looking' | 'found' | 'approx' | 'none' };

/**
 * و / و٢ «التوصيل» of a branch (Trips Partners' BranchDeliveryScreen, 10 Dec 2026): the delivery switch, then where it
 * delivers in one of three ways: «اكتب المنطقة» (the default: an area by its name, its borders when Trips or the map
 * has them, every corner drags), «دواير» (rings around the branch, a fee per distance) or «ارسم بإيدك» (a shape of its
 * own, as TRIPS Ride's zones). Each area has its fee and its time; «نفس المناطق والرسوم لباقي الفروع» copies them.
 * The app draws a border on TRIPS Ride's full map; here the same map on the screen takes the corners (✎ on an area).
 */
@Component({
  selector: 'ts-rd-branch-delivery',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, ...LISTS, ...CONTROLS, ...RD_UI, SheetComponent, FieldComponent, RdZonesMapComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.rsDelivery' | translate" [subtitle]="join(restaurantName, branch?.name)"></ts-appbar>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="loadError" [error]="loadError" (retry)="load()"></ts-error>

      <ng-container *ngIf="d && !loading">
        <section class="ts-section rdz-switch">
          <ts-switch-row
            [title]="'APP.rsDeliveryOnTitle' | translate"
            [subtitle]="(d.enabled ? 'RD.feeOwnLine' : 'RD.branchDeliversHint') | translate"
            [value]="d.enabled"
            (valueChange)="d.enabled = $event; error = null"
          ></ts-switch-row>
        </section>

        <ts-rd-step *ngIf="d.enabled" icon="ti ti-map-2" [color]="aqua" bg="var(--ts-info-bg, #e6f7fa)" [title]="'RD.zonesYouDeliver' | translate" [subtitle]="modeHint | translate">
          <ts-pill-switch [items]="modes" [selected]="d.mode" (selectedChange)="setMode($event)"></ts-pill-switch>

          <!-- اكتب المنطقة: the areas Trips knows; a new one by its name -->
          <div *ngIf="d.mode === 'areas'" class="rdz-search">
            <ts-search [hint]="'RD.typeArea' | translate" [value]="query" (changed)="typed($event)"></ts-search>
            <div class="rdz-found" *ngIf="found.length || typedName(query, found)">
              <button type="button" class="rdz-found__row" *ngFor="let a of found.slice(0, 5)" (click)="addArea(a)">
                <i class="ti ti-map-pin" aria-hidden="true"></i>
                <span><strong>{{ a.name }}</strong><small *ngIf="a.city">{{ a.city }}</small></span>
                <span class="rdz-found__add">{{ 'RD.addIt' | translate }}</span>
              </button>
              <button type="button" class="rdz-found__row" *ngIf="typedName(query, found) as name" (click)="addArea({ name: name, city: '', polygon: [] })">
                <i class="ti ti-map-pin-plus" aria-hidden="true"></i>
                <span><strong>{{ 'RD.addTyped' | translate: { name: name } }}</strong><small>{{ 'RD.addTypedNote' | translate }}</small></span>
              </button>
            </div>
          </div>

          <ts-rd-note *ngIf="d.mode === 'circles' && !hasPin" tone="pending" icon="ti ti-map-pin-off">
            {{ 'RD.branchNoPin' | translate }}
            <button type="button" class="btn btn-link rdz-inline" (click)="go('branches/' + branchId + '/place')">{{ 'RD.branchPlace' | translate }}</button>
          </ts-rd-note>

          <ts-rd-zones-map
            class="rdz-map"
            [center]="center"
            [showBranch]="hasPin"
            [shapes]="shapes"
            [rings]="rings"
            [editing]="editing"
            [drawing]="editing != null"
            [height]="300"
            (corner)="moveCorner($event)"
            (add)="addCorner($event)"
            (removeCorner)="dropCorner($event)"
          ></ts-rd-zones-map>

          <!-- the shape being drawn or corrected -->
          <div *ngIf="editing != null && zones[editing] as z" class="rdz-edit" [style.border-color]="color(editing)">
            <div class="rdz-edit__head">
              <span class="rdz-dot" [style.background]="color(editing)"></span>
              <strong>{{ z.name || ('RD.drawZone' | translate) }}</strong>
              <small>{{ 'RD.mapCorners' | translate: { n: num(z.polygon.length) } }}</small>
            </div>
            <p class="rdz-hint">{{ (z.polygon.length ? 'RD.mapEditHint' : 'RD.mapAreaBorders') | translate }}</p>
            <div class="ts-wrap rdz-edit__actions">
              <button *ngIf="z.name.trim().length >= 2" type="button" class="btn btn-secondary btn-sm" [disabled]="look?.state === 'looking'" (click)="lookUp(editing)">
                <i class="ti ti-world-search"></i>{{ 'RD.mapFindBorders' | translate }}
              </button>
              <button *ngIf="hasPin" type="button" class="btn btn-secondary btn-sm" (click)="circleAround(editing)">
                <i class="ti ti-circle-dashed"></i>{{ 'RD.mapCircleHere' | translate }}
              </button>
              <button type="button" class="btn btn-secondary btn-sm" [disabled]="!z.polygon.length" (click)="dropCorner(z.polygon.length - 1)">
                <i class="ti ti-arrow-back-up"></i>{{ 'RD.mapUndoCorner' | translate }}
              </button>
              <button type="button" class="btn btn-outline-danger btn-sm" [disabled]="!z.polygon.length" (click)="clearCorners(editing)">
                <i class="ti ti-eraser"></i>{{ 'RD.mapClearCorners' | translate }}
              </button>
              <button type="button" class="btn btn-primary btn-sm" (click)="doneEditing()"><i class="ti ti-check"></i>{{ 'APP.done' | translate }}</button>
            </div>
          </div>
          <p *ngIf="editing == null" class="rdz-hint">{{ mapHint | translate }}</p>
          <p *ngIf="look" class="rdz-hint rdz-look" [class.is-none]="look.state === 'none'">
            <i *ngIf="look.state === 'looking'" class="pi pi-spin pi-spinner"></i>
            {{ lookKey(look) | translate: { name: look.name } }}
          </p>

          <div
            *ngFor="let z of zones; let i = index; trackBy: zoneKey"
            class="rdz-card"
            [class.is-selected]="editing === i"
            [style.border-color]="editing === i ? color(i) : null"
          >
            <div class="rdz-card__head">
              <span class="rdz-dot" [style.background]="color(i)"></span>
              <input
                *ngIf="d.mode === 'drawn'; else titleText"
                class="rdz-name"
                [ngModel]="z.name"
                (ngModelChange)="z.name = $event; changed()"
                [attr.aria-label]="'RD.rsZoneArea' | translate"
              />
              <ng-template #titleText><strong class="rdz-title">{{ title(z) }}</strong></ng-template>
              <ts-tag *ngIf="d.mode === 'areas' && z.name.trim() && z.name.trim() === d.branchArea.trim()" tone="info">{{ 'RD.branchArea' | translate }}</ts-tag>
              <ts-tag *ngIf="z.isNew" tone="ok">{{ 'RD.justAdded' | translate }}</ts-tag>
              <button
                *ngIf="d.mode !== 'circles'"
                type="button"
                class="ts-icon-btn rdz-icon"
                [class.is-on]="editing === i"
                [style.color]="editing === i ? color(i) : null"
                [title]="'RD.editOnMap' | translate"
                [attr.aria-label]="'RD.editOnMap' | translate"
                (click)="select(i)"
              >
                <i class="ti ti-pencil-pin"></i>
              </button>
              <button type="button" class="ts-icon-btn rdz-icon rdz-icon--danger" [title]="'APP.delete' | translate" [attr.aria-label]="'APP.delete' | translate" (click)="remove(i)">
                <i class="ti ti-trash"></i>
              </button>
            </div>
            <label *ngIf="d.mode === 'circles'" class="rdz-ring">
              <span>{{ 'RD.ringKm' | translate }}</span>
              <input
                type="range"
                class="form-range"
                dir="ltr"
                [min]="z.fromKm + 0.5"
                max="30"
                step="0.5"
                [ngModel]="clampKm(z)"
                (ngModelChange)="setKm(z, $event)"
              />
              <b class="ts-num">{{ num(z.toKm) }} {{ 'RD.km' | translate }}</b>
            </label>
            <div class="rdz-fields">
              <ts-field class="rdz-fee" [label]="'RD.rsZoneFee' | translate" [number]="true" [suffix]="currency" [value]="z.feeText" (valueChange)="setFee(z, $event)"></ts-field>
              <ts-field [label]="'RD.etaFrom' | translate" [number]="true" [value]="z.minText" (valueChange)="setEta(z, 'min', $event)"></ts-field>
              <ts-field [label]="'RD.etaTo' | translate" [number]="true" [value]="z.maxText" (valueChange)="setEta(z, 'max', $event)"></ts-field>
            </div>
            <ts-switch-row *ngIf="d.mode !== 'circles'" [title]="'RD.rsZoneActive' | translate" [value]="z.isActive" (valueChange)="z.isActive = $event; changed()"></ts-switch-row>
          </div>

          <button type="button" class="btn btn-secondary ts-wide-btn rdz-add" (click)="addPressed()">
            <i class="ti ti-plus"></i>{{ addLabel | translate }}
          </button>
          <ts-rd-note tone="info">{{ (d.mode === 'areas' ? 'RD.outsideNote' : 'RD.modesNote') | translate }}</ts-rd-note>
        </ts-rd-step>

        <ts-rd-note *ngIf="error" tone="danger">
          {{ error | translate }}
          <button *ngIf="error === 'RD.branchNoPin'" type="button" class="btn btn-link rdz-inline" (click)="go('branches/' + branchId + '/place')">
            {{ 'RD.branchPlace' | translate }}
          </button>
        </ts-rd-note>

        <div class="ts-sticky-foot rdz-foot">
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="save()">
            <i *ngIf="busy" class="pi pi-spin pi-spinner"></i><i *ngIf="!busy" class="ti ti-check"></i>{{ 'APP.save' | translate }}
          </button>
          <button type="button" class="btn btn-secondary ts-wide-btn" [disabled]="copying || busy" (click)="copy()">
            <i *ngIf="copying" class="pi pi-spin pi-spinner"></i><i *ngIf="!copying" class="ti ti-copy"></i>
            {{ (d.mode === 'circles' ? 'RD.sameRingsAll' : 'RD.sameZonesAll') | translate }}
          </button>
        </div>
      </ng-container>

      <!-- «ضيف منطقة»: the same search in a sheet -->
      <ts-sheet [open]="picker" [footer]="false" [title]="'RD.addArea' | translate" (openChange)="picker = false">
        <ts-search *ngIf="picker" [hint]="'RD.typeArea' | translate" [value]="pickerQuery" (changed)="pickerTyped($event)"></ts-search>
        <div class="ts-picker-list">
          <button type="button" class="ts-picker-row" *ngFor="let a of pickerFound" (click)="picker = false; addArea(a)">
            <strong><i class="ti ti-map-pin" [style.color]="aqua"></i> {{ a.name }}</strong>
            <small *ngIf="a.city">{{ a.city }}</small>
          </button>
          <button type="button" class="ts-picker-row" *ngIf="typedName(pickerQuery, pickerFound) as name" (click)="picker = false; addArea({ name: name, city: '', polygon: [] })">
            <strong><i class="ti ti-map-pin-plus" [style.color]="aqua"></i> {{ 'RD.addTyped' | translate: { name: name } }}</strong>
            <small>{{ 'RD.addTypedNote' | translate }}</small>
          </button>
        </div>
      </ts-sheet>
    </div>
  `,
  styles: [
    `
      .rdz-switch { padding-top: 6px; padding-bottom: 6px; margin-bottom: 14px; }
      .rdz-search { margin: 12px 0 4px; }
      .rdz-found { margin-top: 6px; display: flex; flex-direction: column; }
      .rdz-found__row {
        display: flex; align-items: center; gap: 10px; padding: 8px 4px; border: 0; border-bottom: 1px solid var(--ts-line);
        background: none; text-align: start; color: var(--ts-ink); cursor: pointer;
      }
      .rdz-found__row:last-child { border-bottom: 0; }
      .rdz-found__row > i { color: #0ea5b7; font-size: 20px; }
      .rdz-found__row > span:nth-child(2) { flex: 1; display: flex; flex-direction: column; min-width: 0; }
      .rdz-found__row small { color: var(--ts-ink-muted); font-size: 12px; }
      .rdz-found__add { color: var(--ts-accent-text, #b85a08); font-weight: 700; font-size: 13px; }
      .rdz-map { margin-top: 12px; }
      .rdz-hint { margin: 6px 0 12px; font-size: 12px; color: var(--ts-ink-muted); }
      .rdz-look { margin-top: -6px; color: var(--ts-ink-soft, #55535e); }
      .rdz-look.is-none { color: var(--ts-accent-text, #b85a08); }
      .rdz-edit { margin: 10px 0 12px; padding: 10px 12px; border: 1.6px solid; border-radius: 12px; background: var(--ts-subtle, #fafafa); }
      .rdz-edit__head { display: flex; align-items: center; gap: 8px; }
      .rdz-edit__head small { color: var(--ts-ink-muted); margin-inline-start: auto; }
      .rdz-edit .rdz-hint { margin: 4px 0 8px; }
      .rdz-edit__actions { gap: 6px; }
      .rdz-edit__actions .btn { display: inline-flex; align-items: center; gap: 4px; }
      .rdz-dot { width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0; }
      .rdz-card {
        margin-bottom: 10px; padding: 6px 8px 4px 12px; border: 1px solid var(--ts-line); border-radius: 12px; background: var(--ts-subtle, #fafafa);
      }
      .rdz-card.is-selected { border-width: 1.6px; }
      .rdz-card__head { display: flex; align-items: center; gap: 8px; min-height: 40px; }
      .rdz-title { flex: 1; min-width: 0; }
      .rdz-name { flex: 1; min-width: 0; border: 0; background: transparent; font-weight: 700; color: var(--ts-ink); padding: 4px 0; border-bottom: 1px dashed var(--ts-line); }
      .rdz-name:focus { outline: none; border-bottom-color: var(--ts-accent, #e8740f); }
      .rdz-icon { width: 34px; height: 34px; color: var(--ts-ink-faint); }
      .rdz-icon--danger { color: var(--ts-danger-ink, #b42318); }
      .rdz-ring { display: flex; align-items: center; gap: 10px; margin: 2px 0 6px; font-size: 12px; color: var(--ts-ink-muted); }
      .rdz-ring input { flex: 1; }
      .rdz-ring b { color: var(--ts-ink); min-width: 52px; text-align: end; }
      .rdz-fields { display: grid; grid-template-columns: 4fr 3fr 3fr; gap: 8px; }
      .rdz-fields ::ng-deep .ts-field { margin-bottom: 4px; }
      .rdz-add { margin: 4px 0 10px; }
      .rdz-inline { padding: 0 4px; vertical-align: baseline; font-weight: 700; }
      .rdz-foot { display: flex; flex-direction: column; gap: 8px; }
      @media (max-width: 480px) { .rdz-fields { grid-template-columns: 1fr 1fr; } .rdz-fee { grid-column: 1 / -1; } }
    `
  ]
})
export class RdBranchDeliveryComponent extends RdScreen implements OnInit {
  private readonly dialogs = inject(StaffDialogs);
  readonly aqua = AQUA;

  d: (BranchDelivery & { areas: EditZone[]; circles: EditZone[]; drawn: EditZone[] }) | null = null;
  branch: Branch | null = null;
  loading = true;
  loadError: unknown = null;
  busy = false;
  copying = false;
  /** An i18n key. */
  error: string | null = null;
  editing: number | null = null;
  look: Look | null = null;

  query = '';
  found: AreaFound[] = [];
  private readonly search$ = new Subject<string>();
  picker = false;
  pickerQuery = '';
  pickerFound: AreaFound[] = [];
  private readonly pickerSearch$ = new Subject<string>();

  shapes: MapShape[] = [];
  rings: number[] = [];
  center: MapPoint | null = null;

  typedName = typedArea;

  ngOnInit(): void {
    this.load();
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => (this.branch = list.find((b) => b.id === this.branchId) ?? null),
        error: () => (this.branch = null)
      })
    );
    this.subs.add(
      this.search$
        .pipe(
          debounceTime(250),
          switchMap((q) => (q.trim().length < 2 ? of([] as AreaFound[]) : this.api.searchAreas(q, this.market).pipe(catchError(() => of([] as AreaFound[])))))
        )
        .subscribe((f) => (this.found = this.query.trim().length < 2 ? [] : f))
    );
    this.subs.add(
      this.pickerSearch$
        .pipe(
          debounceTime(250),
          switchMap((q) => this.api.searchAreas(q, this.market).pipe(catchError(() => of([] as AreaFound[]))))
        )
        .subscribe((f) => (this.pickerFound = f))
    );
  }

  load(): void {
    this.loading = true;
    this.loadError = null;
    this.subs.add(
      this.api.delivery(this.rid, this.branchId).subscribe({
        next: (d) => {
          this.loading = false;
          this.take(d);
        },
        error: (e) => {
          this.loading = false;
          this.loadError = e;
        }
      })
    );
  }

  private take(d: BranchDelivery): void {
    this.d = { ...d, areas: d.areas.map(editZone), circles: d.circles.map(editZone), drawn: d.drawn.map(editZone) };
    this.center = d.lat != null && d.lng != null ? { lat: d.lat, lng: d.lng } : null;
    this.editing = null;
    this.sync();
  }

  // ---------------- what the screen shows ----------------

  /** The branch's market (its currency and where areas are searched). */
  get market(): BranchMarket {
    return this.branch?.market ?? 'Egypt';
  }

  get currency(): string {
    return this.market === 'SaudiArabia' ? (this.text.arabic ? 'ر.س' : 'SAR') : this.text.tr('RD.rsCurrency');
  }

  get hasPin(): boolean {
    return this.center != null;
  }

  get zones(): EditZone[] {
    return this.d ? zonesOf(this.d, this.d.mode) : [];
  }

  get modes(): { key: string; label: string }[] {
    return [
      { key: 'areas', label: this.text.tr('RD.modeAreas') },
      { key: 'circles', label: this.text.tr('RD.modeRings') },
      { key: 'drawn', label: this.text.tr('RD.modeDraw') }
    ];
  }

  get modeHint(): string {
    return { areas: 'RD.zonesAreasHint', circles: 'RD.zonesRingsHint', drawn: 'RD.zonesDrawnHint' }[this.d?.mode ?? 'areas'];
  }

  get mapHint(): string {
    return { areas: 'RD.mapAreasHint', circles: 'RD.mapRingsHint', drawn: 'RD.mapDrawPick' }[this.d?.mode ?? 'areas'];
  }

  get addLabel(): string {
    return { areas: 'RD.addArea', circles: 'RD.addRing', drawn: 'RD.drawZone' }[this.d?.mode ?? 'areas'];
  }

  color(i: number): string {
    return COLORS[i % COLORS.length];
  }

  title(z: EditZone): string {
    if (this.d?.mode !== 'circles') return z.name;
    return z.fromKm <= 0 ? this.text.tr('RD.ringUpTo', { km: fmtNum(z.toKm) }) : this.text.tr('RD.ringFromTo', { from: fmtNum(z.fromKm), to: fmtNum(z.toKm) });
  }

  lookKey(l: Look): string {
    return { looking: 'RD.mapLooking', found: 'RD.mapBordersFound', approx: 'RD.mapBordersApprox', none: 'RD.mapBordersNone' }[l.state];
  }

  zoneKey = (_: number, z: EditZone) => z.uid;

  clampKm(z: EditZone): number {
    return Math.max(z.fromKm + 0.5, Math.min(30, z.toKm));
  }

  /** The map's shapes and rings, after any change of the areas. */
  private sync(): void {
    const d = this.d;
    if (!d) return;
    const zones = zonesOf(d, d.mode);
    this.rings = d.mode === 'circles' && this.hasPin ? zones.map((z) => z.toKm) : [];
    this.shapes =
      d.mode === 'circles'
        ? []
        : zones.map((z, i) => ({ points: z.polygon, color: this.color(i), label: z.name, faded: this.editing != null && this.editing !== i }));
  }

  changed(): void {
    this.error = null;
    this.sync();
  }

  private setZones(z: EditZone[]): void {
    const d = this.d!;
    if (d.mode === 'circles') d.circles = z;
    else if (d.mode === 'drawn') d.drawn = z;
    else d.areas = z;
    this.changed();
  }

  setMode(k: string): void {
    if (!this.d) return;
    this.d.mode = k as ZoneMode;
    this.editing = null;
    this.look = null;
    this.error = null;
    this.sync();
  }

  // ---------------- the zones' fields ----------------

  setFee(z: EditZone, v: string): void {
    z.feeText = v;
    z.fee = parseAmount(v) ?? 0;
    this.error = null;
  }

  setEta(z: EditZone, which: 'min' | 'max', v: string): void {
    if (which === 'min') {
      z.minText = v;
      z.etaMin = whole(v) ?? 0;
    } else {
      z.maxText = v;
      z.etaMax = whole(v) ?? 0;
    }
    this.error = null;
  }

  setKm(z: EditZone, v: number | string): void {
    z.toKm = +(+v).toFixed(1);
    this.changed();
  }

  remove(i: number): void {
    const zones = [...this.zones];
    zones.splice(i, 1);
    this.editing = null;
    this.look = null;
    this.setZones(zones);
  }

  // ---------------- adding ----------------

  typed(q: string): void {
    this.query = q;
    if (q.trim().length < 2) this.found = [];
    this.search$.next(q);
  }

  pickerTyped(q: string): void {
    this.pickerQuery = q;
    this.pickerSearch$.next(q);
  }

  addPressed(): void {
    const mode = this.d?.mode;
    if (mode === 'areas') {
      this.picker = true;
      this.pickerQuery = '';
      this.pickerFound = [];
      this.pickerSearch$.next('');
    } else if (mode === 'circles') this.addRing();
    else this.addDrawn();
  }

  addArea(a: AreaFound): void {
    const zones = this.zones;
    if (zones.some((z) => z.name.trim() === a.name.trim())) {
      this.text.showError(this.text.tr('RD.rsZoneTwice', { area: a.name }));
      return;
    }
    const last = zones.length ? zones[zones.length - 1] : null;
    const z = editZone({
      name: a.name,
      fromKm: 0,
      toKm: 0,
      polygon: a.polygon,
      fee: (last?.fee ?? 15) + 10,
      etaMin: (last?.etaMin ?? 30) + 5,
      etaMax: (last?.etaMax ?? 45) + 10,
      isActive: true,
      isNew: true
    });
    this.setZones([...zones, z]);
    this.query = '';
    this.found = [];
    // 10 Dec 2026: borders the way TRIPS Ride draws its zones: the map looks the area up by its name
    if (a.polygon.length < 3) this.lookUp(this.zones.length - 1);
  }

  private addRing(): void {
    const zones = this.zones;
    const last = zones.length ? zones[zones.length - 1] : null;
    const from = last?.toKm ?? 0;
    this.setZones([
      ...zones,
      editZone({
        name: '',
        fromKm: from,
        toKm: from + 3,
        fee: (last?.fee ?? 5) + 10,
        etaMin: (last?.etaMin ?? 15) + 10,
        etaMax: (last?.etaMax ?? 30) + 15,
        isActive: true,
        isNew: true,
        polygon: []
      })
    ]);
  }

  private addDrawn(): void {
    const zones = this.zones;
    this.setZones([
      ...zones,
      editZone({ name: this.text.tr('RD.drawnName', { n: zones.length + 1 }), fromKm: 0, toKm: 0, fee: 20, etaMin: 30, etaMax: 45, isActive: true, isNew: true, polygon: [] })
    ]);
    this.select(this.zones.length - 1);
  }

  // ---------------- the map ----------------

  /** ✎: corrects area [i] on the map (again: done). */
  select(i: number): void {
    if (this.editing === i) {
      this.doneEditing();
      return;
    }
    const gone = this.finishDrawn();
    if (gone >= 0 && gone < i) i--;
    this.editing = i < this.zones.length ? i : null;
    this.sync();
  }

  doneEditing(): void {
    this.finishDrawn();
    this.editing = null;
    this.sync();
  }

  /** A new drawn area closed without a corner goes again (as the app's _addDrawn). */
  private finishDrawn(): number {
    const i = this.editing;
    const zones = this.zones;
    if (i == null || this.d?.mode !== 'drawn' || i >= zones.length) return -1;
    if (!zones[i].isNew || zones[i].polygon.length) return -1;
    const z = [...zones];
    z.splice(i, 1);
    this.editing = null;
    this.setZones(z);
    return i;
  }

  private edit(i: number, polygon: number[][]): void {
    const zones = this.zones;
    if (i < 0 || i >= zones.length) return;
    zones[i].polygon = polygon;
    this.changed();
  }

  moveCorner(c: MapCorner): void {
    const i = this.editing;
    if (i == null) return;
    const poly = [...this.zones[i].polygon];
    if (c.index >= poly.length) return;
    poly[c.index] = pairOf(c);
    this.edit(i, poly);
  }

  addCorner(p: MapPoint): void {
    const i = this.editing;
    if (i == null) return;
    this.edit(i, insertCorner(this.zones[i].polygon, p));
  }

  dropCorner(index: number): void {
    const i = this.editing;
    if (i == null || index < 0) return;
    const poly = [...this.zones[i].polygon];
    poly.splice(index, 1);
    this.edit(i, poly);
  }

  clearCorners(i: number): void {
    this.edit(i, []);
  }

  /** A circle of 1.5 km around the branch to start the shape from. */
  circleAround(i: number): void {
    if (!this.center) return;
    this.edit(i, circleShape(this.center, 1.5, 16));
  }

  /** Looks area [i] up on OpenStreetMap by its name: its borders, else a circle of about its size, else drawn by hand. */
  async lookUp(i: number): Promise<void> {
    const z = this.zones[i];
    if (!z) return;
    const name = z.name.trim();
    this.look = { name, state: 'looking' };
    let found: MapAreaFound[] = [];
    try {
      found = await findAreaOnMap(name, this.text.arabic ? 'ar' : 'en', this.market);
    } catch {
      found = [];
    }
    // the area may have moved, gone, or got corners meanwhile
    const now = this.zones.indexOf(z);
    if (now < 0 || this.look?.name !== name) return;
    const f = found[0];
    if (!f) {
      this.look = { name, state: 'none' };
      this.editing = now;
      this.sync();
      return;
    }
    if (z.polygon.length < 3 || this.editing === now) {
      z.polygon = f.points;
      this.look = { name, state: f.approx ? 'approx' : 'found' };
      // a circle wants adjusting: its corners drag
      this.editing = f.approx ? now : this.editing;
      this.changed();
    } else this.look = null;
  }

  // ---------------- save ----------------

  private validate(): boolean {
    const d = this.d!;
    // the server refuses rings without the branch's place (a 400 on `circles`)
    this.error = branchZonesError(d) ?? (d.mode === 'circles' && !this.hasPin ? 'RD.branchNoPin' : null);
    return !this.error;
  }

  save(): void {
    if (!this.d || this.busy) return;
    this.finishDrawn();
    if (!this.validate()) return;
    const enabled = this.d.enabled;
    this.busy = true;
    this.api.saveDelivery(this.rid, this.branchId, this.d).subscribe({
      next: (saved) => {
        this.busy = false;
        this.take(saved);
        this.look = null;
        this.text.showDone(this.text.tr(enabled ? 'APP.rsDeliverySavedOn' : 'APP.rsDeliverySavedOff'));
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }

  async copy(): Promise<void> {
    if (!this.d || this.copying) return;
    const ok = await this.dialogs.confirm({ title: this.text.tr('RD.sameZonesAll'), message: this.text.tr('RD.sameZonesAllQ'), confirm: this.text.tr('RD.copy') });
    if (!ok) return;
    this.finishDrawn();
    if (!this.validate()) return;
    this.copying = true;
    this.api
      .saveDelivery(this.rid, this.branchId, this.d)
      .pipe(switchMap((saved) => (this.take(saved), this.api.copyDeliveryToAll(this.rid, this.branchId))))
      .subscribe({
        next: (n) => {
          this.copying = false;
          this.text.showDone(this.text.tr('RD.copiedTo', { n: fmtNum(n) }));
        },
        error: (e) => {
          this.copying = false;
          this.text.showError(e);
        }
      });
  }
}
