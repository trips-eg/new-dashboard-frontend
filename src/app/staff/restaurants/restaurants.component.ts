import { Component, Input, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { LISTS } from '../ui/lists';
import { StaffDialogs } from '../ui/dialogs';
import { mediaUrl } from '../core/staff-http';
import { P, StaffSession } from '../core/session';
import { fmtMoney2, fmtNum, parseAmount } from '../core/format';
import { RestaurantDish, RestaurantsApi, SECTION_ICONS, StaffRestaurant, TripsFeeType, cuisineLabel, dishRequest, isFeatured, restaurantState, restaurantsBase, sectionIconOf, sectionTripsFee, tripsFeeOf } from './restaurants-api';
import { RESTAURANT_MANAGE, tripsPriceFor } from './restaurant-manage';
import { mapLinkOf } from './map-link';
import { HOW_RESTAURANT, HOW_RESTAURANTS, HowItWorksComponent } from '../ui/how-it-works';
import { RdHubComponent } from './delivery/delivery-hub.component';
import { RdBranchSheetComponent, rdPath } from './delivery/delivery-ui';
import { RestaurantTripsFeeComponent } from './trips-fee.component';
import { ratingSummary } from '../ui/stars';

// The model and the API moved to restaurants-api.ts (6 Dec 2026); the screens and specs still import them from here
export * from './restaurants-api';

/**
 * a-restaurants: every restaurant of the market, with a switch for the ones customers see. Also the «مطاعم» tab of
 * v-products ([embedded]): a vendor's own restaurants (the server answers a vendor with its company's only).
 * «مطعم جديد» (6 Dec 2026, the owner: restaurants managed like outings) for an admin with Company.Create and every vendor.
 */
@Component({
  selector: 'ts-restaurants',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, ...LISTS, HowItWorksComponent],
  template: `
    <div class="ts-screen" [class.ts-embedded]="embedded">
      <ts-appbar *ngIf="!embedded" [title]="'APP.restaurantsTitle' | translate" [subtitle]="'APP.restaurantsCount' | translate: { n: num(rows.length) }">
        <a *ngIf="canCreate" class="ts-fab ts-fab--float" [routerLink]="[base, 'new']"><i class="ti ti-plus"></i>{{ 'APP.rsNew' | translate }}</a>
        <!-- «طلبات المطاعم» (10 Dec 2026): every restaurant's delivery and pickup orders -->
        <a *ngIf="!vendor" class="btn btn-secondary" [routerLink]="[base, 'orders']"><i class="ti ti-receipt"></i>{{ 'RD.restaurantsOrders' | translate }}</a>
        <!-- «شكاوى المطاعم» (11 Dec 2026) -->
        <a *ngIf="!vendor" class="btn btn-secondary" [routerLink]="[base, 'complaints']"><i class="ti ti-message-report"></i>{{ 'RC.title' | translate }}</a>
        <!-- «تقرير المطاعم» (20 Dec 2026): admins with the company permission -->
        <a *ngIf="canReport" class="btn btn-secondary" [routerLink]="[base, 'report']" data-report-link><i class="ti ti-table"></i>{{ 'RREP.title' | translate }}</a>
      </ts-appbar>
      <ts-how-it-works *ngIf="!embedded" key="restaurants" [steps]="how"></ts-how-it-works>
      <div class="ts-listbar">
        <div class="ts-spread">
          <ts-search class="ts-grow" [hint]="'APP.restaurantsSearch' | translate" (changed)="term = $event"></ts-search>
          <a *ngIf="embedded && canCreate" class="ts-fab" [routerLink]="[base, 'new']"><i class="ti ti-plus"></i>{{ 'APP.rsNew' | translate }}</a>
        </div>
        <ts-segmented [items]="tabs()" [selected]="tab" (changed)="tab = $event"></ts-segmented>
      </div>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !error">
        <div class="ts-restaurant-grid">
          <a *ngFor="let r of shown()" class="ts-list-card" [routerLink]="[base, r.id]">
            <span class="ts-thumb" style="background: var(--ts-selected)">
              <img *ngIf="logo(r) as src; else noLogo" [src]="src" alt="" />
              <ng-template #noLogo><i class="ti ti-tools-kitchen-2 ts-thumb__icon" style="color: var(--ts-main-ink, var(--ts-navy))"></i></ng-template>
            </span>
            <span class="ts-card-row__main">
              <span class="ts-card-title ts-clamp2">{{ r.name }}</span>
              <span class="ts-muted">{{ vendor ? '' : r.companyName }}<ng-container *ngIf="r.area">{{ vendor ? '' : ' · ' }}{{ r.area }}</ng-container></span>
              <span class="ts-muted">{{ 'APP.restaurantDishes' | translate: { n: num(r.dishesCount) } }}<ng-container *ngIf="r.maxDiscountPercent > 0"> · {{ 'APP.restaurantUpTo' | translate: { n: num(r.maxDiscountPercent) } }}</ng-container></span>
              <!-- the customers' rating (20 Dec 2026) -->
              <span *ngIf="rating(r) as x" class="ts-muted ts-num" data-rating-line>{{ x }}</span>
              <span class="ts-wrap" style="margin-top: 6px">
                <ts-pill [tone]="state(r).tone">{{ state(r).label | translate }}</ts-pill>
                <ts-pill *ngIf="featured(r)" tone="pending">{{ 'APP.restaurantFeatured' | translate }}</ts-pill>
              </span>
            </span>
            <i class="ti ti-chevron-left ts-chev"></i>
          </a>
        </div>
        <ts-empty
          *ngIf="!shown().length"
          icon="ti ti-tools-kitchen-2"
          [message]="(vendor && !rows.length ? 'APP.rsStartHint' : 'APP.noRestaurants') | translate"
          [action]="canCreate && !rows.length ? ('APP.rsNew' | translate) : null"
          (act)="create()"
        ></ts-empty>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .ts-restaurant-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr)); gap: 10px; }
      .ts-thumb img { width: 100%; height: 100%; object-fit: cover; }
    `
  ]
})
export class RestaurantsComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  private readonly router = inject(Router);
  /** Inside v-products' tabs: no app bar, the button beside the search. */
  @Input() embedded = false;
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

  get vendor(): boolean {
    return this.session.isVendor;
  }

  /** «تقرير المطاعم»: admins with the company permission (as the report's API). */
  get canReport(): boolean {
    return !this.vendor && this.session.can(P.companyCreate);
  }

  /** «⭐ 4.3 (12 تقييم)», empty before anyone rated it. */
  rating(r: StaffRestaurant): string {
    return ratingSummary(r.rating, r.ratingCount, (k, p) => this.text.tr(k, p));
  }

  /** /a/products/restaurants or, for a vendor, /v/products/restaurants. */
  get base(): string {
    return restaurantsBase(this.vendor);
  }

  /** POST api/staff/restaurants: a vendor for its own company, an admin with Company.Create for any. */
  get canCreate(): boolean {
    return this.vendor || this.session.can(P.companyCreate);
  }

  create(): void {
    this.router.navigate([this.base, 'new']);
  }

  private inTab(r: StaffRestaurant, tab: string): boolean {
    switch (tab) {
      case 'visible':
        return r.isVisible;
      case 'notVisible':
        return !r.isVisible;
      case 'published':
        return r.isPublished;
      case 'unpublished':
        return !r.isPublished;
      case 'blocked':
        return r.isBlocked;
      case 'featured':
        return isFeatured(r);
      default:
        return true;
    }
  }

  tabs() {
    const count = (tab: string) => this.rows.filter((r) => this.inTab(r, tab)).length;
    const all = [
      { key: 'all', label: this.text.tr('APP.allVendors'), count: this.rows.length },
      { key: 'visible', label: this.text.tr('APP.restaurantVisible'), count: count('visible') },
      { key: 'notVisible', label: this.text.tr('APP.restaurantNotVisible'), count: count('notVisible') },
      // 6 Dec 2026: the flags the list already has, as on the trips' and outings' lists
      { key: 'published', label: this.text.tr('APP.published'), count: count('published') },
      { key: 'unpublished', label: this.text.tr('APP.restaurantDraft'), count: count('unpublished') },
      { key: 'blocked', label: this.text.tr('APP.restaurantHidden'), count: count('blocked') },
      { key: 'featured', label: this.text.tr('APP.restaurantFeatured'), count: count('featured') }
    ];
    // the first three always; the others when some restaurant has the flag (or the tab is open)
    return all.filter((t, i) => i < 3 || t.count > 0 || t.key === this.tab);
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

/**
 * a-restaurant / v-restaurant: the restaurant, its hours, menu and delivery areas, and the admin's hide / featured
 * switches. 6 Dec 2026 (the owner: restaurants managed like outings): with the right to write (a vendor on its own, an
 * admin with Company.Create) its data, publishing, hours, menu (dishes, photos, section discounts, the menu from a file)
 * and delivery are changed here, and the day's bookings are listed.
 */
@Component({
  selector: 'ts-restaurant',
  standalone: true,
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, ...RESTAURANT_MANAGE, HowItWorksComponent, RdHubComponent, RdBranchSheetComponent, RestaurantTripsFeeComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="r?.name || ('APP.restaurantsTitle' | translate)">
        <a *ngIf="r && canWrite" class="btn btn-primary" [routerLink]="[base, id, 'edit']"><i class="ti ti-edit"></i>{{ 'APP.editData' | translate }}</a>
      </ts-appbar>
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
              <a *ngIf="!vendor; else plainCompany" [routerLink]="['/a/more/vendors', r.companyId]">{{ r.companyName }}</a>
              <ng-template #plainCompany>{{ r.companyName }}</ng-template>
            </ts-info>
            <ts-info *ngIf="r.cuisines?.length" [label]="'APP.restaurantCuisines' | translate" [value]="cuisinesLine()" [numeric]="false"></ts-info>
            <ts-info *ngIf="r.area || r.city" [label]="'APP.restaurantArea' | translate" [value]="[r.area, r.city].filter(present).join('، ')" [numeric]="false"></ts-info>
            <ts-info *ngIf="r.address" [label]="'APP.address' | translate" [value]="r.address" [numeric]="false"></ts-info>
            <ts-info *ngIf="r.phone" [label]="'APP.phone' | translate" [value]="r.phone"></ts-info>
            <ts-info [label]="'APP.restaurantServices' | translate" [value]="services()" [numeric]="false"></ts-info>
            <ts-info [label]="'APP.restaurantDiscount' | translate" [value]="r.maxDiscountPercent > 0 ? ('APP.restaurantUpTo' | translate: { n: num(r.maxDiscountPercent) }) : '—'" [numeric]="false"></ts-info>
            <!-- the customers' rating (20 Dec 2026) -->
            <ts-info *ngIf="ratingLine" [label]="'APP.rating' | translate" [value]="ratingLine" [numeric]="false" data-rating-line></ts-info>
            <ts-info *ngIf="featured" [label]="'APP.restaurantFeatured' | translate" [value]="'APP.restaurantFeaturedUntil' | translate: { d: (r.featuredUntil | date: 'yyyy-MM-dd') }" [numeric]="false"></ts-info>
            <ts-info *ngIf="mapLink" [label]="'APP.rsOnMap' | translate" [numeric]="false">
              <a [href]="mapLink" target="_blank" rel="noopener">{{ 'APP.rsOpenMap' | translate }} <i class="ti ti-external-link"></i></a>
            </ts-info>
            <ts-info *ngIf="r.commercialDocuments != null" [label]="'APP.commercialRegister' | translate" [value]="r.commercialDocuments ? ('APP.rsRegisterSaved' | translate: { n: num(r.commercialDocuments) }) : ('APP.notUploaded' | translate)" [numeric]="false"></ts-info>
          </div>
          <div *ngIf="r.images?.length" class="ts-restaurant-photos">
            <a *ngFor="let p of r.images" [href]="img(p.url)" target="_blank" rel="noopener"><img [src]="img(p.url)" alt="" loading="lazy" /></a>
          </div>
        </ts-card>

        <ts-card *ngIf="canWrite" [title]="'APP.rsManage' | translate">
          <div *ngIf="!r.isPublished" class="ts-note" [class.ts-note--pending]="!ready" [class.ts-note--ok]="ready">
            <i class="ti" [class.ti-checklist]="!ready" [class.ti-circle-check]="ready"></i>
            <span>
              <strong>{{ 'APP.rsReady' | translate: { n: num(readyCount) } }}</strong>
              <p>{{ (ready ? 'APP.rsReadyHint' : 'APP.rsPublishNeeds') | translate }}</p>
            </span>
          </div>
          <div class="ts-wrap">
            <a class="ts-action-chip" [routerLink]="[base, id, 'edit']"><i class="ti ti-edit"></i>{{ 'APP.editData' | translate }}</a>
            <button type="button" class="ts-action-chip" [class.is-danger]="r.isPublished" [disabled]="busy" (click)="togglePublished()">
              <i class="ti" [class.ti-eye]="!r.isPublished" [class.ti-eye-off]="r.isPublished"></i>{{ (r.isPublished ? 'APP.rsUnpublish' : 'APP.rsPublish') | translate }}
            </button>
            <button type="button" class="ts-action-chip" (click)="sheet = 'hours'"><i class="ti ti-clock"></i>{{ 'APP.rsHoursEdit' | translate }}</button>
            <button type="button" class="ts-action-chip" (click)="addDish('')"><i class="ti ti-plus"></i>{{ 'APP.rsAddDish' | translate }}</button>
            <button type="button" class="ts-action-chip" (click)="sheet = 'import'"><i class="ti ti-file-upload"></i>{{ 'APP.rsImportTitle' | translate }}</button>
            <!-- 17 Dec 2026, the owner: everything in one place: the delivery screens that were rows of «التوصيل من الفروع»
                 are here (a branch's screen asks which branch). «عدّل التوصيل» left this card: the «التوصيل» card's
                 «تعديل» opens the same sheet. -->
            <a class="ts-action-chip" [routerLink]="branchesLink" data-manage="branches"><i class="ti ti-building-store"></i>{{ 'RD.branches' | translate }}</a>
            <button type="button" class="ts-action-chip" (click)="branchSheet = 'shift'" data-manage="shift"><i class="ti ti-list-check"></i>{{ 'RD.shiftTitle' | translate }}</button>
            <button type="button" class="ts-action-chip" (click)="branchSheet = 'delivery'" data-manage="zones"><i class="ti ti-map-2"></i>{{ 'RD.zonesYouDeliver' | translate }}</button>
            <button type="button" class="ts-action-chip" (click)="branchSheet = 'settings'" data-manage="settings"><i class="ti ti-adjustments"></i>{{ 'RD.deliverySettings' | translate }}</button>
          </div>
        </ts-card>

        <!-- «رسوم Trips» of this restaurant (11 Dec 2026): a fixed amount or a percent of every order; admins only -->
        <ts-restaurant-trips-fee *ngIf="canAdmin" [r]="r" (saved)="load()"></ts-restaurant-trips-fee>

        <!-- delivery from branches (10 Dec 2026): setup, branches, areas on the map, settings, shift, orders.
             Right under «إدارة المطعم» (11 Dec 2026, the owner couldn't find it under a long menu). -->
        <ts-rd-hub *ngIf="canWrite" [restaurantId]="id"></ts-rd-hub>

        <ts-card [title]="'APP.restaurantHours' | translate" icon="ti ti-clock">
          <button card-action *ngIf="canWrite" type="button" class="btn btn-link" (click)="sheet = 'hours'"><i class="ti ti-edit"></i>{{ 'APP.edit' | translate }}</button>
          <ts-info *ngFor="let d of days" [label]="d.name" [value]="d.hours || ('APP.restaurantClosedDay' | translate)" [numeric]="false"></ts-info>
        </ts-card>

        <ts-card [title]="'APP.restaurantMenu' | translate: { n: num(r.dishesCount) }" icon="ti ti-tools-kitchen-2">
          <button card-action *ngIf="canWrite" type="button" class="btn btn-link" (click)="addDish('')"><i class="ti ti-plus"></i>{{ 'APP.rsAddDish' | translate }}</button>
          <div *ngIf="!sections.length" class="ts-muted">{{ 'APP.restaurantNoMenu' | translate }}</div>
          <div *ngFor="let s of sections" class="ts-menu-section">
            <div class="ts-menu-section__title ts-spread">
              <!-- 19 Dec 2026: the section's icon in the customer app; a writer changes it -->
              <button
                *ngIf="s.name"
                type="button"
                class="ts-section-icon"
                [class.is-set]="sectionIcon(s.name).isSet"
                [disabled]="!canWrite"
                [attr.data-section-icon]="s.name"
                [attr.aria-label]="'APP.rsSectionIcon' | translate"
                [title]="'APP.rsSectionIcon' | translate"
                (click)="iconFor = iconFor === s.name ? null : s.name"
              >
                <i class="ti" [ngClass]="iconClass(sectionIcon(s.name).icon)"></i>
              </button>
              <span class="ts-grow">{{ s.name || ('APP.restaurantOtherDishes' | translate) }}</span>
              <ts-tag *ngIf="sectionDiscount(s.name) as d" tone="ok">{{ 'APP.rsSectionDiscountIs' | translate: { n: num(d) } }}</ts-tag>
              <!-- 17 Dec 2026: a section's own Trips fee (admins) -->
              <ts-tag *ngIf="canAdmin && sectionFee(s.name) as f" [attr.data-section-fee-tag]="s.name">{{ 'RD.feeTitle' | translate }}: <bdi>{{ f }}</bdi></ts-tag>
              <button *ngIf="canAdmin && s.name" type="button" class="btn btn-link btn-sm" (click)="feeCard?.openFor({ section: s.name, name: s.name })" [attr.data-section-fee]="s.name"><i class="ti ti-receipt-tax"></i>{{ 'RD.feeTitle' | translate }}</button>
              <ng-container *ngIf="canWrite">
                <button *ngIf="s.name" type="button" class="btn btn-link btn-sm" (click)="editSectionDiscount(s.name)"><i class="ti ti-percentage"></i>{{ 'APP.rsSectionDiscount' | translate }}</button>
                <button type="button" class="btn btn-link btn-sm" (click)="addDish(s.name)"><i class="ti ti-plus"></i>{{ 'APP.rsAddDish' | translate }}</button>
              </ng-container>
            </div>
            <div *ngIf="canWrite && s.name && iconFor === s.name" class="ts-icon-picker" [attr.data-icon-picker]="s.name">
              <div class="ts-muted ts-icon-picker__hint">{{ 'APP.rsSectionIconHint' | translate }}</div>
              <div class="ts-icon-picker__grid">
                <button
                  *ngFor="let c of sectionIcons"
                  type="button"
                  class="ts-icon-choice"
                  [class.is-on]="c.key === sectionIcon(s.name).icon"
                  [attr.data-icon]="c.key"
                  [disabled]="busy"
                  (click)="setSectionIcon(s.name, c.key)"
                >
                  <i class="ti" [ngClass]="c.icon"></i>
                  <span>{{ iconLabel(c) }}</span>
                </button>
              </div>
              <div class="ts-spread">
                <button *ngIf="sectionIcon(s.name).isSet" type="button" class="btn btn-link btn-sm" data-icon-auto [disabled]="busy" (click)="setSectionIcon(s.name, null)">
                  <i class="ti ti-sparkles"></i>{{ 'APP.rsSectionIconAuto' | translate }}
                </button>
                <button type="button" class="btn btn-link btn-sm" (click)="iconFor = null">{{ 'close' | translate }}</button>
              </div>
            </div>
            <ng-container *ngFor="let m of s.items">
            <div class="ts-dish" [class.is-off]="!m.isAvailable">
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
                <small *ngIf="!(m.priceBefore > m.price)" class="ts-muted">{{ 'APP.rsNoDiscount' | translate }}</small>
                <small *ngIf="canAdmin && dishFee(m) as f" class="ts-muted" [attr.data-dish-fee-line]="m.id">{{ 'RD.feeTitle' | translate }}: <bdi>{{ f }}</bdi></small>
              </span>
              <span *ngIf="canWrite" class="ts-dish__tools">
                <input type="checkbox" role="switch" class="form-check-input" [checked]="m.isAvailable" [disabled]="busy" (change)="toggleDish(m)" [title]="'APP.rsDishVisible' | translate" [attr.aria-label]="'APP.rsDishVisible' | translate" />
                <label class="ts-icon-btn" [title]="'APP.rsDishPhoto' | translate">
                  <i class="ti ti-camera"></i>
                  <input type="file" hidden accept="image/png,image/jpeg,image/webp" (change)="uploadDishPhoto(m, $any($event.target).files); $any($event.target).value = ''" />
                </label>
                <button *ngIf="m.imageUrl" type="button" class="ts-icon-btn" [class.is-on]="styleFor === m.id" (click)="styleFor = styleFor === m.id ? null : m.id" [title]="'APP.rsPhotoStyle' | translate" [attr.aria-label]="'APP.rsPhotoStyle' | translate" [attr.data-dish-photo-style]="m.id"><i class="ti ti-photo-cog"></i></button>
                <button type="button" class="ts-icon-btn" [disabled]="busy" (click)="editDishDiscount(m)" [title]="'APP.rsChangeDishDiscount' | translate" [attr.aria-label]="'APP.rsChangeDishDiscount' | translate" [attr.data-dish-discount]="m.id"><i class="ti ti-percentage"></i></button>
                <button *ngIf="canAdmin" type="button" class="ts-icon-btn" (click)="feeCard?.openFor({ menuItemId: m.id, name: m.name })" [title]="'RD.feeTitle' | translate" [attr.aria-label]="'RD.feeTitle' | translate" [attr.data-dish-fee]="m.id"><i class="ti ti-receipt-tax"></i></button>
                <button type="button" class="ts-icon-btn" (click)="editDish(m)" [title]="'APP.edit' | translate"><i class="ti ti-edit"></i></button>
                <button type="button" class="ts-icon-btn" (click)="deleteDish(m)" [title]="'APP.delete' | translate"><i class="ti ti-trash"></i></button>
              </span>
            </div>
            <!-- 19 Dec 2026: how the app shows the photo: cut out on a circle, or whole (writing, a scene) -->
            <div *ngIf="canWrite && styleFor === m.id" class="ts-icon-picker" [attr.data-photo-style-picker]="m.id">
              <div class="ts-muted ts-icon-picker__hint" data-photo-style-now>
                {{ (m.imageCutoutUrl ? 'APP.rsPhotoStyleNowCutout' : 'APP.rsPhotoStyleNowWhole') | translate }}
              </div>
              <div class="ts-icon-picker__grid">
                <button
                  *ngFor="let c of photoStyles"
                  type="button"
                  class="ts-icon-choice"
                  style="width: auto; min-width: 120px"
                  [class.is-on]="c.key === (m.photoStyle || 'auto')"
                  [attr.data-photo-style]="c.key"
                  [disabled]="busy"
                  [title]="c.hint | translate"
                  (click)="setPhotoStyle(m, c.key)"
                >
                  <i class="ti" [ngClass]="c.icon"></i>
                  <span>{{ c.label | translate }}</span>
                </button>
              </div>
              <div class="ts-spread">
                <span class="ts-muted" style="font-size: 12px">{{ 'APP.rsPhotoStyleAutoHint' | translate }}</span>
                <button type="button" class="btn btn-link btn-sm" (click)="styleFor = null">{{ 'close' | translate }}</button>
              </div>
            </div>
            </ng-container>
          </div>
          <div *ngIf="canWrite && drafts.length" class="ts-menu-section">
            <div class="ts-menu-section__title">{{ 'APP.rsDrafts' | translate: { n: num(drafts.length) } }}</div>
            <p class="ts-muted" style="font-size: 12px">{{ 'APP.rsDraftsHint' | translate }}</p>
            <div *ngFor="let m of drafts" class="ts-dish is-off">
              <span class="ts-grow">
                <span class="ts-card-title">{{ m.name }}</span>
                <span *ngIf="m.section" class="ts-muted"> · {{ m.section }}</span>
              </span>
              <span class="ts-num ts-muted">{{ m.priceBefore | ts }}</span>
              <span class="ts-dish__tools">
                <button type="button" class="ts-icon-btn" (click)="editDish(m)" [title]="'APP.edit' | translate"><i class="ti ti-edit"></i></button>
                <button type="button" class="ts-icon-btn" (click)="deleteDish(m)" [title]="'APP.delete' | translate"><i class="ti ti-trash"></i></button>
              </span>
            </div>
          </div>
        </ts-card>

        <ts-card *ngIf="r.deliveryEnabled || canWrite" [title]="'APP.restaurantDelivery' | translate" icon="ti ti-motorbike">
          <button card-action *ngIf="canWrite" type="button" class="btn btn-link" (click)="sheet = 'delivery'"><i class="ti ti-edit"></i>{{ 'APP.edit' | translate }}</button>
          <div *ngIf="!r.deliveryEnabled" class="ts-muted">{{ 'APP.rsDeliveryOff' | translate }}</div>
          <ng-container *ngIf="r.deliveryEnabled">
            <div *ngIf="!r.deliveryZones?.length" class="ts-muted">{{ 'APP.restaurantNoZones' | translate }}</div>
            <ts-info *ngFor="let z of r.deliveryZones" [label]="z.area" [numeric]="false">
              <span class="ts-num">{{ z.fee | ts }}</span>
              <span class="ts-muted"> · {{ 'APP.restaurantEta' | translate: { a: z.etaMinMinutes, b: z.etaMaxMinutes } }}</span>
              <span *ngIf="!z.isActive" class="ts-muted"> · {{ 'APP.hidden' | translate }}</span>
            </ts-info>
          </ng-container>
        </ts-card>

        <ts-restaurant-bookings [restaurantId]="id"></ts-restaurant-bookings>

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

    <ng-container *ngIf="r && canWrite">
      <ts-restaurant-hours-sheet *ngIf="sheet === 'hours'" [r]="r" (closed)="sheet = null" (saved)="sheet = null; load()"></ts-restaurant-hours-sheet>
      <ts-rd-branch-sheet *ngIf="branchSheet" [restaurantId]="id" [screen]="branchSheet" (closed)="branchSheet = null"></ts-rd-branch-sheet>
      <ts-restaurant-delivery-sheet *ngIf="sheet === 'delivery'" [r]="r" (closed)="sheet = null" (saved)="sheet = null; load()"></ts-restaurant-delivery-sheet>
      <ts-restaurant-dish-sheet
        *ngIf="sheet === 'dish'"
        [restaurantId]="id"
        [dish]="dish"
        [section]="dishSection"
        [sections]="sectionNames()"
        [minimum]="r.minimumDiscountPercent ?? 20"
        [advice]="r.discountAdvice ?? []"
        (closed)="sheet = null"
        (saved)="sheet = null; load()"
      ></ts-restaurant-dish-sheet>
      <ts-restaurant-menu-import-sheet *ngIf="sheet === 'import'" [restaurantId]="id" (closed)="sheet = null" (saved)="sheet = null; load()"></ts-restaurant-menu-import-sheet>
    </ng-container>
  `,
  styles: [
    `
      .ts-restaurant-cover { width: 100%; max-height: 220px; object-fit: cover; border-radius: 16px; display: block; margin-bottom: 12px; }
      .ts-thumb img { width: 100%; height: 100%; object-fit: cover; }
      .ts-menu-section + .ts-menu-section { margin-top: 14px; }
      .ts-menu-section__title { font-weight: 700; margin-bottom: 6px; }
      .ts-section-icon { width: 38px; height: 38px; flex: none; border-radius: 50%; border: 2px solid #f26b1d; background: #fff0e5; color: #f26b1d; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; padding: 0; margin-inline-end: 8px; }
      .ts-section-icon:disabled { opacity: 1; cursor: default; }
      .ts-section-icon:not(:disabled):hover { background: #f26b1d; color: #fff; }
      .ts-icon-picker { border: 1px solid var(--ts-line, #eee); border-radius: 14px; padding: 10px 12px; margin-bottom: 8px; background: #fffaf6; }
      .ts-icon-picker__hint { font-weight: 400; font-size: 13px; margin-bottom: 8px; }
      .ts-icon-picker__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
      .ts-icon-choice { display: flex; flex-direction: column; align-items: center; gap: 4px; border: 1px solid var(--ts-line, #eee); border-radius: 12px; background: #fff; padding: 8px 4px; font-size: 12px; line-height: 1.3; }
      .ts-icon-choice i { font-size: 24px; color: #f26b1d; }
      .ts-icon-choice.is-on { border: 2px solid #f26b1d; background: #fff0e5; font-weight: 700; }
      .ts-dish { display: flex; align-items: center; gap: 10px; padding: 6px 0; border-top: 1px solid var(--ts-line, #eee); }
      .ts-dish.is-off { opacity: 0.55; }
      .ts-dish__tools { display: flex; align-items: center; gap: 2px; }
      .ts-dish__tools .form-check-input { margin: 0 6px; cursor: pointer; }
      .ts-restaurant-photos { display: flex; gap: 8px; overflow-x: auto; margin-top: 10px; padding-bottom: 4px; }
      .ts-restaurant-photos img { width: 96px; height: 72px; object-fit: cover; border-radius: 10px; display: block; }
      .ts-dish > .ts-grow { flex: 1 1 0; min-width: 0; overflow-wrap: anywhere; }
      .ts-menu-section__title { flex-wrap: wrap; row-gap: 4px; }
      .ts-menu-section__title > .ts-grow { min-width: 0; overflow-wrap: anywhere; }
      /* A phone: a section's buttons wrap under its name, a dish's buttons go to their own row under it */
      @media (max-width: 575px) {
        .ts-menu-section__title > .ts-grow { flex: 1 1 calc(100% - 64px); }
        .ts-menu-section__title > .btn { padding-inline: 6px; }
        .ts-dish { flex-wrap: wrap; row-gap: 4px; }
        .ts-dish__tools { flex: 1 1 100%; flex-wrap: wrap; justify-content: flex-end; }
        .ts-icon-picker__grid { grid-template-columns: repeat(auto-fill, minmax(72px, 1fr)); }
        .ts-icon-choice[style] { min-width: 0 !important; }
      }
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
  /** Imported dishes still without a Trips price (hidden from the menu above; the writer prices them). */
  drafts: RestaurantDish[] = [];
  /** The open sheet of the managing. */
  sheet: 'hours' | 'delivery' | 'dish' | 'import' | null = null;
  /** A branch's delivery screen asked from «إدارة المطعم» ('shift', 'delivery', 'settings'): the branch picker opens it. */
  branchSheet: string | null = null;

  /** «الفروع» (the delivery branches) of this restaurant. */
  get branchesLink(): string {
    return rdPath(this.session.isVendor, this.id, 'branches');
  }
  dish: RestaurantDish | null = null;
  dishSection = '';

  /** The admin switches need Company.Create on the backend (StaffRestaurantAdminController). */
  get canAdmin(): boolean {
    return !this.session.isVendor && this.session.can(P.companyCreate);
  }

  get vendor(): boolean {
    return this.session.isVendor;
  }

  /** StaffRestaurantsController's writer: a vendor on its own restaurants, an admin with Company.Create. */
  get canWrite(): boolean {
    return this.session.isVendor || this.session.can(P.companyCreate);
  }

  get base(): string {
    return restaurantsBase(this.vendor);
  }

  /** What publishing needs (SetPublishedAsync): opening hours and a dish customers can order; the data is there. */
  get readyCount(): number {
    const r = this.r;
    if (!r) return 0;
    return 1 + ((r.openingHours ?? []).length ? 1 : 0) + ((r.menu ?? []).some((m) => m.isAvailable && !m.isDraft) ? 1 : 0);
  }

  get ready(): boolean {
    return this.readyCount === 3;
  }

  /** «⭐ 4.3 (12 تقييم)», empty before anyone rated it. */
  get ratingLine(): string {
    return ratingSummary(this.r?.rating, this.r?.ratingCount, (k, p) => this.text.tr(k, p));
  }

  get mapLink(): string | null {
    return this.r?.latitude != null && this.r?.longitude != null ? mapLinkOf(this.r.latitude, this.r.longitude) : null;
  }

  cuisinesLine(): string {
    return (this.r?.cuisines ?? []).map((c) => cuisineLabel(c, (k) => this.text.tr(k))).join(' · ');
  }

  sectionNames(): string[] {
    return this.sections.map((s) => s.name).filter((s) => !!s);
  }

  /** The menu's «رسوم Trips» buttons open the fee card's sheet for a section or a dish (17 Dec 2026). */
  @ViewChild(RestaurantTripsFeeComponent) feeCard?: RestaurantTripsFeeComponent;

  private feeLine(fee: { type: TripsFeeType; value: number | null } | null): string | null {
    if (!fee?.type) return null;
    return this.text.tr(fee.type === 'fixed' ? 'RD.feePieceLine' : 'RD.feeItemPercentLine', { v: this.num(fee.value ?? 0) });
  }

  sectionFee(name: string): string | null {
    return this.feeLine(sectionTripsFee(this.r, name));
  }

  dishFee(m: { tripsFeeType?: string | null; tripsFeeValue?: number | null }): string | null {
    return this.feeLine(tripsFeeOf(m));
  }

  /** The dish whose «شكل الصورة» is open (19 Dec 2026). */
  styleFor: number | null = null;
  readonly photoStyles = [
    { key: 'auto', icon: 'ti-sparkles', label: 'APP.rsPhotoStyleAuto', hint: 'APP.rsPhotoStyleAutoHint' },
    { key: 'cutout', icon: 'ti-cut', label: 'APP.rsPhotoStyleCutout', hint: 'APP.rsPhotoStyleCutoutHint' },
    { key: 'whole', icon: 'ti-photo', label: 'APP.rsPhotoStyleWhole', hint: 'APP.rsPhotoStyleWholeHint' }
  ];

  /** Saves how the app shows the dish's photo and reads the restaurant again (the cut-out follows within a minute). */
  setPhotoStyle(m: { id: number; photoStyle?: string }, style: string): void {
    if ((m.photoStyle || 'auto') === style) return;
    this.busy = true;
    this.api.setDishPhotoStyle(this.id, m.id, style).subscribe({
      next: () => {
        this.busy = false;
        this.styleFor = null;
        this.text.showDone(this.text.tr('APP.rsPhotoStyleSaved'));
        this.load();
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }

  readonly sectionIcons = SECTION_ICONS;
  /** The section whose icon picker is open. */
  iconFor: string | null = null;

  sectionIcon(name: string): { icon: string; isSet: boolean } {
    return sectionIconOf(this.r, name);
  }

  iconClass(key: string): string {
    return SECTION_ICONS.find((c) => c.key === key)?.icon ?? 'ti-tools-kitchen-2';
  }

  iconLabel(c: { ar: string; en: string }): string {
    return this.text.arabic ? c.ar : c.en;
  }

  /** Saves the section's icon (null: back to the one its name suggests) and reads the restaurant again. */
  setSectionIcon(section: string, icon: string | null): void {
    this.busy = true;
    this.api.setSectionIcon(this.id, section, icon).subscribe({
      next: () => {
        this.busy = false;
        this.iconFor = null;
        this.text.showDone(this.text.tr('APP.rsSectionIconSaved'));
        this.load();
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }

  sectionDiscount(name: string): number | null {
    return this.r?.sectionDiscounts?.find((s) => s.section === name)?.discountPercent ?? null;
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
    // «جهّز التوصيل» (10 Dec 2026) opens the page with the menu import sheet
    if (typeof history !== 'undefined' && history.state?.sheet === 'import' && this.canWrite) this.sheet = 'import';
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
    this.drafts = (r.menu ?? []).filter((x) => x.isDraft);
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

  // ---------------- managing (6 Dec 2026) ----------------

  /** Publishes (422 RESTAURANT_NOT_READY without hours and a dish), or hides it from the app after a yes. */
  async togglePublished(): Promise<void> {
    const publish = !this.r!.isPublished;
    if (!publish) {
      const ok = await this.dialogs.confirm({
        title: this.text.tr('APP.rsUnpublish'),
        message: this.text.tr('APP.rsUnpublishConfirm'),
        confirm: this.text.tr('APP.rsUnpublish'),
        danger: true
      });
      if (!ok) return;
    }
    this.run(this.api.setPublished(this.id, publish));
  }

  addDish(section: string): void {
    this.dish = null;
    this.dishSection = section ?? '';
    this.sheet = 'dish';
  }

  editDish(m: RestaurantDish): void {
    this.dish = m;
    this.dishSection = m.section ?? '';
    this.sheet = 'dish';
  }

  /** Shown or hidden from customers: the dish as it is with isAvailable switched (422 when its discount is too small). */
  toggleDish(m: RestaurantDish): void {
    this.run(this.api.updateDish(this.id, m.id, { ...dishRequest(m), isAvailable: !m.isAvailable }));
  }

  async deleteDish(m: RestaurantDish): Promise<void> {
    const ok = await this.dialogs.confirm({
      title: this.text.tr('APP.rsDeleteDish'),
      message: this.text.tr('APP.rsDeleteDishQ', { name: m.name }),
      confirm: this.text.tr('APP.delete'),
      danger: true
    });
    if (ok) this.run(this.api.deleteDish(this.id, m.id));
  }

  uploadDishPhoto(m: RestaurantDish, list: FileList | null): void {
    const f = list?.[0];
    if (!f) return;
    if (!/^image\/(png|jpe?g|webp)$/.test(f.type) || f.size > 10 * 1024 * 1024) {
      this.text.showError(this.text.tr('APP.imageRejected', { n: f.name, mb: 10 }));
      return;
    }
    this.run(this.api.uploadDishImage(this.id, m.id, f));
  }

  /**
   * «غيّر خصم الصنف» (17 Dec 2026, as in Trips Partners): one dish's own percent, from the minimum (0 for restaurants
   * since 17 Dec) to 90; the server keeps the Trips price the percent gives (0% = the menu price).
   */
  async editDishDiscount(m: RestaurantDish): Promise<void> {
    const minimum = this.r?.minimumDiscountPercent ?? 20;
    const v = await this.dialogs.ask({
      title: this.text.tr('APP.rsDishDiscountTitle', { name: m.name }),
      label: this.text.tr('APP.rsDishDiscountLabel', { n: fmtNum(minimum), price: fmtNum(m.priceBefore) }),
      initial: String(m.priceBefore > m.price ? m.discountPercent : 0),
      lines: 1,
      number: true
    });
    if (v == null) return;
    const percent = parseAmount(v);
    if (percent == null || percent < 0 || percent + 0.005 < minimum || percent > 90) {
      this.text.showError(this.text.tr('APP.rsDishDiscountRange', { n: fmtNum(minimum) }));
      return;
    }
    const price = tripsPriceFor(m.priceBefore, percent, minimum);
    this.busy = true;
    this.api.updateDish(this.id, m.id, { ...dishRequest(m), price }).subscribe({
      next: () => {
        this.busy = false;
        this.text.showDone(this.text.tr('APP.rsDishDiscountSaved', { price: price % 1 ? fmtMoney2(price) : fmtNum(price) }));
        this.load();
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }

  /** «خصم القسم»: one discount for every dish of the section; empty removes it (the dishes keep their prices). */
  async editSectionDiscount(section: string): Promise<void> {
    const minimum = this.r?.minimumDiscountPercent ?? 20;
    const current = this.sectionDiscount(section);
    const v = await this.dialogs.ask({
      title: this.text.tr('APP.rsSectionDiscountTitle', { section }),
      label: this.text.tr('APP.rsSectionDiscountLabel', { n: fmtNum(minimum) }),
      initial: current == null ? '' : String(current),
      required: false,
      lines: 1,
      number: true
    });
    if (v == null) return;
    const percent = v.trim() ? parseAmount(v) : null;
    if (v.trim() && (percent == null || percent < 0 || percent + 0.005 < minimum || percent > 90)) {
      this.text.showError(this.text.tr('APP.rsSectionDiscountRange', { n: fmtNum(minimum) }));
      return;
    }
    this.busy = true;
    this.api.setSectionDiscount(this.id, section, percent).subscribe({
      next: (res) => {
        this.busy = false;
        this.text.showDone(percent == null ? this.text.tr('APP.rsSectionDiscountRemoved') : this.text.tr('APP.rsSectionDiscountDone', { n: fmtNum(res?.dishesRepriced ?? 0) }));
        this.load();
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}
