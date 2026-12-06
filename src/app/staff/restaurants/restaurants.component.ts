import { Component, Injectable, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, map } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { LISTS } from '../ui/lists';
import { StaffDialogs } from '../ui/dialogs';
import { StaffHttp, mediaUrl } from '../core/staff-http';
import { P, StaffSession } from '../core/session';
import { fmtNum } from '../core/format';
import { HOW_RESTAURANT, HOW_RESTAURANTS, HowItWorksComponent } from '../ui/how-it-works';

/** StaffRestaurantDto (GET api/staff/restaurants, …/{id}): the fields the dashboard shows. */
export interface StaffRestaurant {
  id: number;
  companyId: number;
  companyName: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  cuisines: string[];
  area: string;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  isPublished: boolean;
  isBlocked: boolean;
  /** Published, not blocked, its company on: customers see it. */
  isVisible: boolean;
  acceptsDineIn: boolean;
  deliveryEnabled: boolean;
  featuredUntil?: string | null;
  maxDiscountPercent: number;
  dishesCount: number;
  hiddenDishesCount: number;
  openingHours?: { dayOfWeek: number; opens: string; closes: string }[];
  menu?: {
    id: number;
    section?: string | null;
    name: string;
    description?: string | null;
    imageUrl?: string | null;
    priceBefore: number;
    price: number;
    discountPercent: number;
    isAvailable: boolean;
    isDraft?: boolean;
  }[];
  deliveryZones?: { id?: number | null; area: string; fee: number; etaMinMinutes: number; etaMaxMinutes: number; isActive: boolean }[];
}

/** The restaurants of the dashboard's market (StaffRestaurantsController + the admin's StaffRestaurantAdminController). */
@Injectable({ providedIn: 'root' })
export class RestaurantsApi {
  private readonly http = inject(StaffHttp);

  list(): Observable<StaffRestaurant[]> {
    return this.http.get<StaffRestaurant[]>('/api/staff/restaurants').pipe(map((d) => d ?? []));
  }

  get(id: number): Observable<StaffRestaurant> {
    return this.http.get<StaffRestaurant>(`/api/staff/restaurants/${id}`);
  }

  /** PUT api/staff/admin/restaurants/{id}/blocked: hides it from customers (admins only). */
  setBlocked(id: number, isBlocked: boolean): Observable<unknown> {
    return this.http.put(`/api/staff/admin/restaurants/${id}/blocked`, { isBlocked });
  }

  /** PUT api/staff/admin/restaurants/{id}/featured: { months } adds months from now (or from the current end); { featuredUntil: null } ends it. */
  setFeatured(id: number, body: { months?: number; featuredUntil?: null }): Observable<unknown> {
    return this.http.put(`/api/staff/admin/restaurants/${id}/featured`, body);
  }
}

export type RestaurantTone = 'danger' | 'cancelled' | 'ok' | 'pending';

/** محظور / مش منشور / مستني الشركة تتفعّل / ظاهر للعملاء. */
export function restaurantState(r: StaffRestaurant): { label: string; tone: RestaurantTone } {
  if (r.isBlocked) return { label: 'APP.restaurantHidden', tone: 'danger' };
  if (!r.isPublished) return { label: 'APP.restaurantDraft', tone: 'cancelled' };
  if (!r.isVisible) return { label: 'APP.restaurantWaitsCompany', tone: 'pending' };
  return { label: 'APP.restaurantVisible', tone: 'ok' };
}

export function isFeatured(r: StaffRestaurant, now = new Date()): boolean {
  return !!r.featuredUntil && new Date(r.featuredUntil) > now;
}

/** a-restaurants: every restaurant of the market, with a switch for the ones customers see. */
@Component({
  selector: 'ts-restaurants',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, ...LISTS, HowItWorksComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'APP.restaurantsTitle' | translate" [subtitle]="'APP.restaurantsCount' | translate: { n: num(rows.length) }"></ts-appbar>
      <ts-how-it-works key="restaurants" [steps]="how"></ts-how-it-works>
      <div class="ts-listbar">
        <ts-search [hint]="'APP.restaurantsSearch' | translate" (changed)="term = $event"></ts-search>
        <ts-segmented [items]="tabs()" [selected]="tab" (changed)="tab = $event"></ts-segmented>
      </div>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !error">
        <div class="ts-restaurant-grid">
          <a *ngFor="let r of shown()" class="ts-list-card" [routerLink]="['/a/products/restaurants', r.id]">
            <span class="ts-thumb" style="background: var(--ts-selected)">
              <img *ngIf="logo(r) as src; else noLogo" [src]="src" alt="" />
              <ng-template #noLogo><i class="ti ti-tools-kitchen-2 ts-thumb__icon" style="color: var(--ts-main-ink, var(--ts-navy))"></i></ng-template>
            </span>
            <span class="ts-card-row__main">
              <span class="ts-card-title ts-clamp2">{{ r.name }}</span>
              <span class="ts-muted">{{ r.companyName }}<ng-container *ngIf="r.area"> · {{ r.area }}</ng-container></span>
              <span class="ts-muted">{{ 'APP.restaurantDishes' | translate: { n: num(r.dishesCount) } }}<ng-container *ngIf="r.maxDiscountPercent > 0"> · {{ 'APP.restaurantUpTo' | translate: { n: num(r.maxDiscountPercent) } }}</ng-container></span>
              <span class="ts-wrap" style="margin-top: 6px">
                <ts-pill [tone]="state(r).tone">{{ state(r).label | translate }}</ts-pill>
                <ts-pill *ngIf="featured(r)" tone="pending">{{ 'APP.restaurantFeatured' | translate }}</ts-pill>
              </span>
            </span>
            <i class="ti ti-chevron-left ts-chev"></i>
          </a>
        </div>
        <ts-empty *ngIf="!shown().length" icon="ti ti-tools-kitchen-2" [message]="'APP.noRestaurants' | translate"></ts-empty>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .ts-restaurant-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(340px, 1fr)); gap: 10px; }
      .ts-thumb img { width: 100%; height: 100%; object-fit: cover; }
    `
  ]
})
export class RestaurantsComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  rows: StaffRestaurant[] = [];
  loading = true;
  error: unknown = null;
  term = '';
  tab = 'all';
  num = fmtNum;
  state = restaurantState;
  featured = (r: StaffRestaurant) => isFeatured(r);
  readonly how = HOW_RESTAURANTS;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.api.list().subscribe({
      next: (r) => {
        this.rows = r;
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  logo(r: StaffRestaurant): string | null {
    return mediaUrl(r.logoUrl) ?? mediaUrl(r.coverImageUrl);
  }

  private inTab(r: StaffRestaurant, tab: string): boolean {
    return tab === 'visible' ? r.isVisible : tab === 'notVisible' ? !r.isVisible : true;
  }

  tabs() {
    const count = (tab: string) => this.rows.filter((r) => this.inTab(r, tab)).length;
    return [
      { key: 'all', label: this.text.tr('APP.allVendors'), count: this.rows.length },
      { key: 'visible', label: this.text.tr('APP.restaurantVisible'), count: count('visible') },
      { key: 'notVisible', label: this.text.tr('APP.restaurantNotVisible'), count: count('notVisible') }
    ];
  }

  shown(): StaffRestaurant[] {
    const t = this.term.trim().toLowerCase();
    return this.rows.filter(
      (r) =>
        this.inTab(r, this.tab) &&
        (!t || [r.name, r.companyName, r.area, r.city ?? '', ...(r.cuisines ?? [])].some((x) => (x ?? '').toLowerCase().includes(t)))
    );
  }
}

/** a-restaurant: the restaurant, its hours, menu and delivery areas, and the admin's hide / featured switches. */
@Component({
  selector: 'ts-restaurant',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, HowItWorksComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="r?.name || ('APP.restaurantsTitle' | translate)"></ts-appbar>
      <ts-how-it-works key="restaurant" [steps]="how"></ts-how-it-works>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="r && !loading">
        <img *ngIf="cover" class="ts-restaurant-cover" [src]="cover" alt="" />
        <ts-card>
          <div class="ts-person">
            <span class="ts-thumb" style="width: 56px; height: 56px; background: var(--ts-selected)">
              <img *ngIf="logo; else noLogo" [src]="logo" alt="" />
              <ng-template #noLogo><i class="ti ti-tools-kitchen-2 ts-thumb__icon"></i></ng-template>
            </span>
            <h2 class="ts-person__name ts-grow">{{ r.name }}</h2>
            <ts-pill [tone]="state.tone">{{ state.label | translate }}</ts-pill>
          </div>
          <p *ngIf="r.description" class="ts-muted" style="margin: 8px 0 0">{{ r.description }}</p>
          <div style="margin-top: 8px">
            <ts-info [label]="'APP.company' | translate" [numeric]="false">
              <a [routerLink]="['/a/more/vendors', r.companyId]">{{ r.companyName }}</a>
            </ts-info>
            <ts-info *ngIf="r.cuisines?.length" [label]="'APP.restaurantCuisines' | translate" [value]="r.cuisines.join(' · ')" [numeric]="false"></ts-info>
            <ts-info *ngIf="r.area || r.city" [label]="'APP.restaurantArea' | translate" [value]="[r.area, r.city].filter(present).join('، ')" [numeric]="false"></ts-info>
            <ts-info *ngIf="r.address" [label]="'APP.address' | translate" [value]="r.address" [numeric]="false"></ts-info>
            <ts-info *ngIf="r.phone" [label]="'APP.phone' | translate" [value]="r.phone"></ts-info>
            <ts-info [label]="'APP.restaurantServices' | translate" [value]="services()" [numeric]="false"></ts-info>
            <ts-info [label]="'APP.restaurantDiscount' | translate" [value]="r.maxDiscountPercent > 0 ? ('APP.restaurantUpTo' | translate: { n: num(r.maxDiscountPercent) }) : '—'" [numeric]="false"></ts-info>
            <ts-info *ngIf="featured" [label]="'APP.restaurantFeatured' | translate" [value]="'APP.restaurantFeaturedUntil' | translate: { d: (r.featuredUntil | date: 'yyyy-MM-dd') }" [numeric]="false"></ts-info>
          </div>
        </ts-card>

        <ts-card [title]="'APP.restaurantHours' | translate" icon="ti ti-clock">
          <ts-info *ngFor="let d of days" [label]="d.name" [value]="d.hours || ('APP.restaurantClosedDay' | translate)" [numeric]="false"></ts-info>
        </ts-card>

        <ts-card [title]="'APP.restaurantMenu' | translate: { n: num(r.dishesCount) }" icon="ti ti-tools-kitchen-2">
          <div *ngIf="!sections.length" class="ts-muted">{{ 'APP.restaurantNoMenu' | translate }}</div>
          <div *ngFor="let s of sections" class="ts-menu-section">
            <div class="ts-menu-section__title">{{ s.name || ('APP.restaurantOtherDishes' | translate) }}</div>
            <div *ngFor="let m of s.items" class="ts-dish" [class.is-off]="!m.isAvailable">
              <span class="ts-thumb" style="width: 48px; height: 48px">
                <img *ngIf="img(m.imageUrl) as src; else noImg" [src]="src" alt="" />
                <ng-template #noImg><i class="ti ti-bowl ts-thumb__icon"></i></ng-template>
              </span>
              <span class="ts-grow">
                <span class="ts-card-title">{{ m.name }}</span>
                <span *ngIf="!m.isAvailable" class="ts-muted"> · {{ 'APP.hidden' | translate }}</span>
                <span *ngIf="m.description" class="ts-muted ts-clamp2" style="display: block">{{ m.description }}</span>
              </span>
              <span class="ts-end-col">
                <strong class="ts-num">{{ m.price | ts }}</strong>
                <small *ngIf="m.priceBefore > m.price" class="ts-muted ts-num"><s>{{ m.priceBefore | ts }}</s> −{{ num(m.discountPercent) }}%</small>
              </span>
            </div>
          </div>
        </ts-card>

        <ts-card *ngIf="r.deliveryEnabled" [title]="'APP.restaurantDelivery' | translate" icon="ti ti-motorbike">
          <div *ngIf="!r.deliveryZones?.length" class="ts-muted">{{ 'APP.restaurantNoZones' | translate }}</div>
          <ts-info *ngFor="let z of r.deliveryZones" [label]="z.area" [numeric]="false">
            <span class="ts-num">{{ z.fee | ts }}</span>
            <span class="ts-muted"> · {{ 'APP.restaurantEta' | translate: { a: z.etaMinMinutes, b: z.etaMaxMinutes } }}</span>
            <span *ngIf="!z.isActive" class="ts-muted"> · {{ 'APP.hidden' | translate }}</span>
          </ts-info>
        </ts-card>

        <ng-container *ngIf="canAdmin">
          <button type="button" class="btn ts-wide-btn" [class.btn-primary]="!featured" [class.btn-secondary]="featured" [disabled]="busy" (click)="feature()">
            <i class="ti ti-star"></i>{{ (featured ? 'APP.restaurantFeatureMore' : 'APP.restaurantFeature') | translate }}
          </button>
          <button *ngIf="featured" type="button" class="btn btn-outline-secondary ts-wide-btn" [disabled]="busy" (click)="unfeature()" style="margin-top: 10px">
            <i class="ti ti-star-off"></i>{{ 'APP.restaurantUnfeature' | translate }}
          </button>
          <button type="button" class="btn ts-wide-btn" [class.btn-outline-danger]="!r.isBlocked" [class.btn-secondary]="r.isBlocked" [disabled]="busy" (click)="toggleBlocked()" style="margin-top: 10px">
            <i class="ti" [class.ti-eye-off]="!r.isBlocked" [class.ti-eye]="r.isBlocked"></i>{{ (r.isBlocked ? 'APP.restaurantShow' : 'APP.restaurantHide') | translate }}
          </button>
        </ng-container>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .ts-restaurant-cover { width: 100%; max-height: 220px; object-fit: cover; border-radius: 16px; display: block; margin-bottom: 12px; }
      .ts-thumb img { width: 100%; height: 100%; object-fit: cover; }
      .ts-menu-section + .ts-menu-section { margin-top: 14px; }
      .ts-menu-section__title { font-weight: 700; margin-bottom: 6px; }
      .ts-dish { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-top: 1px solid var(--ts-line, #eee); }
      .ts-dish.is-off { opacity: 0.55; }
    `
  ]
})
export class RestaurantComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly session = inject(StaffSession);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  num = fmtNum;
  present = (x: unknown) => !!x;
  readonly how = HOW_RESTAURANT;

  id = 0;
  r: StaffRestaurant | null = null;
  loading = true;
  busy = false;
  error: unknown = null;
  sections: { name: string; items: NonNullable<StaffRestaurant['menu']> }[] = [];
  days: { name: string; hours: string }[] = [];

  /** The admin switches need Company.Create on the backend (StaffRestaurantAdminController). */
  get canAdmin(): boolean {
    return !this.session.isVendor && this.session.can(P.companyCreate);
  }

  get state() {
    return restaurantState(this.r!);
  }

  get featured(): boolean {
    return !!this.r && isFeatured(this.r);
  }

  get logo(): string | null {
    return mediaUrl(this.r?.logoUrl);
  }

  get cover(): string | null {
    return mediaUrl(this.r?.coverImageUrl);
  }

  img(path: string | null | undefined): string | null {
    return mediaUrl(path);
  }

  ngOnInit(): void {
    this.id = +this.route.snapshot.paramMap.get('id')!;
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.api.get(this.id).subscribe({
      next: (r) => {
        this.show(r);
        this.loading = false;
      },
      error: (e) => {
        this.error = e;
        this.loading = false;
      }
    });
  }

  private show(r: StaffRestaurant): void {
    this.r = r;
    const groups = new Map<string, NonNullable<StaffRestaurant['menu']>>();
    for (const m of (r.menu ?? []).filter((x) => !x.isDraft)) {
      const key = (m.section ?? '').trim();
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    this.sections = [...groups.entries()].map(([name, items]) => ({ name, items }));
    // Saturday first, as the week reads in Egypt; DayOfWeek is .NET's (0 Sunday … 6 Saturday)
    const names = new Intl.DateTimeFormat(this.text.arabic ? 'ar-EG' : 'en', { weekday: 'long' });
    this.days = [6, 0, 1, 2, 3, 4, 5].map((d) => ({
      name: names.format(new Date(2026, 0, 4 + d)), // 4 Jan 2026 is a Sunday
      hours: (r.openingHours ?? [])
        .filter((h) => h.dayOfWeek === d)
        .map((h) => `${h.opens.slice(0, 5)} – ${h.closes.slice(0, 5)}`)
        .join('، ')
    }));
  }

  services(): string {
    const r = this.r!;
    const parts = [r.acceptsDineIn ? this.text.tr('APP.restaurantDineIn') : null, r.deliveryEnabled ? this.text.tr('APP.restaurantDelivery') : null].filter(Boolean);
    return parts.length ? parts.join(' · ') : '—';
  }

  private run(call: Observable<unknown>): void {
    this.busy = true;
    call.subscribe({
      next: () => {
        this.busy = false;
        this.text.showDone(this.text.tr('APP.saved'));
        this.load();
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }

  async feature(): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr(this.featured ? 'APP.restaurantFeatureMore' : 'APP.restaurantFeature'),
      message: this.text.tr('APP.restaurantFeatureQ'),
      confirm: this.text.tr('APP.yes')
    });
    if (ok) this.run(this.api.setFeatured(this.id, { months: 3 }));
  }

  async unfeature(): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('APP.restaurantUnfeature'),
      message: this.text.tr('APP.restaurantUnfeatureQ'),
      confirm: this.text.tr('APP.yes'),
      danger: true
    });
    if (ok) this.run(this.api.setFeatured(this.id, { featuredUntil: null }));
  }

  async toggleBlocked(): Promise<void> {
    const hide = !this.r!.isBlocked;
    const ok = await this.dialogs.confirm({
      title: this.text.tr(hide ? 'APP.restaurantHide' : 'APP.restaurantShow'),
      message: this.text.tr(hide ? 'APP.restaurantHideQ' : 'APP.restaurantShowQ'),
      confirm: this.text.tr('APP.yes'),
      danger: hide
    });
    if (ok) this.run(this.api.setBlocked(this.id, hide));
  }
}
