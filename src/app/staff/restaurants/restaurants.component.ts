import { ItemOperationsComponent } from '../operations/operations.component';
import { Component, Input, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, concat, toArray } from 'rxjs';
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
              <img *ngIf="logo(r) as src; else noLogo" [src]="src" alt="" (error)="brokenImages.add(src)" />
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

  /** Pictures that did not open: the cover, else the restaurant icon, shows in their place. */
  readonly brokenImages = new Set<string>();

  logo(r: StaffRestaurant): string | null {
    return [mediaUrl(r.logoUrl), mediaUrl(r.coverImageUrl)].find((src) => !!src && !this.brokenImages.has(src)) ?? null;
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
  imports: [CommonModule, RouterModule, TranslateModule, ...KIT, ...RESTAURANT_MANAGE, HowItWorksComponent, RdHubComponent, RdBranchSheetComponent, RestaurantTripsFeeComponent, ItemOperationsComponent],
  template: `
    <!-- 20 Dec 2026 (the owner: «خليها مفهومة والأيقونات يبان كل واحدة بتاعت إيه وضيف ألوان»): a header with the cover,
         tabs (menu, branches and delivery, bookings), and every dish button with its name and colour. On a wide screen the
         restaurant's details sit in a side column; on a phone or tablet they are the «نظرة عامة» tab. Nothing was removed. -->
    <div class="ts-screen ts-rp" [class.is-tab-about]="tab === 'about'">
      <ts-appbar [title]="'APP.restaurantsTitle' | translate"></ts-appbar>
      <ts-how-it-works key="restaurant" [steps]="how"></ts-how-it-works>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ng-container *ngIf="r && !loading">
        <div class="ts-rp-hero" [class.has-cover]="cover">
          <img *ngIf="cover" class="ts-rp-cover" [src]="cover" alt="" />
          <header class="ts-rp-head">
            <span class="ts-rp-logo">
              <img *ngIf="logo as src; else noLogo" [src]="src" alt="" (error)="brokenImages.add(src)" />
              <ng-template #noLogo><i class="ti ti-tools-kitchen-2" aria-hidden="true"></i></ng-template>
            </span>
            <div class="ts-rp-head__text">
              <div class="ts-rp-head__name">
                <h2>{{ r.name }}</h2>
                <ts-pill [tone]="state.tone">{{ state.label | translate }}</ts-pill>
                <ts-pill *ngIf="featured" tone="pending">{{ 'APP.restaurantFeatured' | translate }}</ts-pill>
              </div>
              <div class="ts-rp-meta">
                <span *ngIf="r.cuisines?.length" class="ts-rp-chip is-blue"><i class="ti ti-chef-hat" aria-hidden="true"></i>{{ cuisinesLine() }}</span>
                <span *ngIf="r.area || r.city" class="ts-rp-chip"><i class="ti ti-map-pin" aria-hidden="true"></i>{{ [r.area, r.city].filter(present).join('، ') }}</span>
                <span class="ts-rp-chip"><i class="ti ti-armchair" aria-hidden="true"></i>{{ services() }}</span>
                <span *ngIf="ratingLine" class="ts-rp-chip" data-rating-chip>{{ ratingLine }}</span>
                <span *ngIf="r.maxDiscountPercent > 0" class="ts-rp-chip is-green"><i class="ti ti-discount" aria-hidden="true"></i>{{ 'APP.restaurantUpTo' | translate: { n: num(r.maxDiscountPercent) } }}</span>
              </div>
            </div>
            <div *ngIf="canWrite" class="ts-rp-head__actions">
              <button type="button" class="btn" [class.btn-outline-danger]="r.isPublished" [class.btn-success]="!r.isPublished" [disabled]="busy" (click)="togglePublished()" data-publish>
                <i class="ti" [class.ti-eye]="!r.isPublished" [class.ti-eye-off]="r.isPublished"></i>{{ (r.isPublished ? 'APP.rsUnpublish' : 'APP.rsPublish') | translate }}
              </button>
              <a class="btn btn-primary" [routerLink]="[base, id, 'edit']"><i class="ti ti-edit"></i>{{ 'APP.editData' | translate }}</a>
            </div>
          </header>
        </div>

        <div *ngIf="canWrite && !r.isPublished" class="ts-rp-ready" [class.is-ok]="ready" data-ready>
          <strong>{{ 'APP.rsReady' | translate: { n: num(readyCount) } }}</strong>
          <span *ngFor="let c of readyChecks" class="ts-rp-ready__item" [class.is-done]="c.done">
            <i class="ti" [class.ti-circle-check]="c.done" [class.ti-circle-dashed]="!c.done" aria-hidden="true"></i>{{ c.label | translate }}
          </span>
          <p>{{ (ready ? 'APP.rsReadyHint' : 'APP.rsPublishNeeds') | translate }}</p>
        </div>

        <nav class="ts-rp-tabs" role="tablist" [attr.aria-label]="'RSP.tabs' | translate">
          <button *ngFor="let t of tabs" type="button" role="tab" class="ts-rp-tab" [class.ts-rp-tab--about]="t.key === 'about'" [class.is-on]="tab === t.key" [attr.aria-selected]="tab === t.key" [attr.data-tab]="t.key" (click)="tab = t.key">
            <i class="ti" [ngClass]="t.icon" aria-hidden="true"></i>{{ t.label | translate: { n: num(r.dishesCount) } }}
          </button>
        </nav>

        <div class="ts-rp-body">
          <div class="ts-rp-main">
            <!-- the menu -->
            <div role="tabpanel" class="ts-rp-panel" [hidden]="mainTab !== 'menu'" data-panel="menu">
              <details *ngIf="canWrite" class="ts-rp-legend" [open]="legendOpen" (toggle)="legendOpen = $any($event.target).open">
                <summary><i class="ti ti-info-circle" aria-hidden="true"></i>{{ 'RSP.legendTitle' | translate }}</summary>
                <div class="ts-rp-legend__grid">
                  <div *ngFor="let t of legend" class="ts-rp-legend__item">
                    <span class="ts-rp-legend__icon" [ngClass]="'is-' + t.tone"><i class="ti" [ngClass]="t.icon" aria-hidden="true"></i></span>
                    <span><strong>{{ t.label | translate }}</strong><small>{{ t.hint | translate }}</small></span>
                  </div>
                </div>
              </details>

              <ts-card [title]="'APP.restaurantMenu' | translate: { n: num(r.dishesCount) }" icon="ti ti-tools-kitchen-2" iconBg="#ffefe2" iconColor="#b85a08">
                <div *ngIf="canWrite" class="ts-rp-toolbar">
                  <button type="button" class="btn btn-outline-secondary" (click)="branchSheet = 'shift'" data-manage="shift"><i class="ti ti-list-check"></i>{{ 'RD.shiftTitle' | translate }}</button>
                  <button type="button" class="btn btn-outline-secondary" (click)="sheet = 'import'"><i class="ti ti-file-upload"></i>{{ 'APP.rsImportTitle' | translate }}</button>
                  <!-- 21 Dec 2026: one discount for the whole menu (every section and the dishes without one) -->
                  <button type="button" class="btn btn-outline-success" [disabled]="busy || !sections.length" (click)="editMenuDiscount()" data-menu-discount>
                    <i class="ti ti-percentage"></i>{{ 'RSP.menuDiscount' | translate }}<ng-container *ngIf="menuDiscount() as d"> · <bdi class="ts-num">{{ num(d.percent) }}%</bdi></ng-container>
                  </button>
                  <button type="button" class="btn btn-primary" (click)="addDish('')"><i class="ti ti-plus"></i>{{ 'APP.rsAddDish' | translate }}</button>
                </div>
                <!-- 21 Dec 2026: a long menu folds; each section opens on its arrow -->
                <div *ngIf="sections.length > 1" class="ts-rp-fold-all">
                  <button type="button" class="btn btn-link btn-sm" (click)="setAllOpen(true)" data-open-all><i class="ti ti-chevrons-down"></i>{{ 'RSP.openAll' | translate }}</button>
                  <button type="button" class="btn btn-link btn-sm" (click)="setAllOpen(false)" data-close-all><i class="ti ti-chevrons-up"></i>{{ 'RSP.closeAll' | translate }}</button>
                </div>
                <div *ngIf="!sections.length" class="ts-muted">{{ 'APP.restaurantNoMenu' | translate }}</div>
                <div *ngFor="let s of sections" class="ts-menu-section">
                  <div class="ts-menu-section__title ts-rp-section" [class.is-closed]="isClosed(s.name)">
                    <button
                      type="button"
                      class="ts-rp-fold"
                      [class.is-closed]="isClosed(s.name)"
                      [attr.aria-expanded]="!isClosed(s.name)"
                      [attr.aria-label]="(isClosed(s.name) ? 'RSP.sectionOpen' : 'RSP.sectionClose') | translate"
                      [title]="(isClosed(s.name) ? 'RSP.sectionOpen' : 'RSP.sectionClose') | translate"
                      [attr.data-section-fold]="s.name"
                      (click)="toggleSection(s.name)"
                    >
                      <i class="ti ti-chevron-down" aria-hidden="true"></i>
                    </button>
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
                    <span class="ts-rp-section__name is-clickable" (click)="toggleSection(s.name)">
                      <strong>{{ s.name || ('APP.restaurantOtherDishes' | translate) }}</strong>
                      <small>{{ 'RSP.sectionCount' | translate: { n: num(s.items.length) } }}</small>
                    </span>
                    <ts-tag *ngIf="sectionDiscount(s.name) as d" tone="ok">{{ 'APP.rsSectionDiscountIs' | translate: { n: num(d) } }}</ts-tag>
                    <!-- 17 Dec 2026: a section's own Trips fee (admins) -->
                    <ts-tag *ngIf="canAdmin && sectionFee(s.name) as f" [attr.data-section-fee-tag]="s.name">{{ 'RD.feeTitle' | translate }}: <bdi>{{ f }}</bdi></ts-tag>
                    <span *ngIf="canWrite" class="ts-rp-section__tools">
                      <button *ngIf="s.name" type="button" class="ts-rp-tool is-green" (click)="editSectionDiscount(s.name)"><i class="ti ti-percentage"></i>{{ 'APP.rsSectionDiscount' | translate }}</button>
                      <button *ngIf="canAdmin && s.name" type="button" class="ts-rp-tool is-orange" (click)="feeCard?.openFor({ section: s.name, name: s.name })" [attr.data-section-fee]="s.name"><i class="ti ti-receipt-tax"></i>{{ 'RD.feeTitle' | translate }}</button>
                      <button type="button" class="ts-rp-tool is-plain" (click)="openSection(s.name); addDish(s.name)"><i class="ti ti-plus"></i>{{ 'RSP.sectionAdd' | translate }}</button>
                    </span>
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
                  <ng-container *ngFor="let m of isClosed(s.name) ? [] : s.items">
                    <div class="ts-dish ts-rp-dish" [class.is-off]="!m.isAvailable">
                      <span class="ts-thumb ts-rp-dish__img">
                        <img *ngIf="img(m.imageUrl || m.samplePhotoUrl) as src; else noImg" [src]="src" alt="" />
                        <ng-template #noImg><i class="ti ti-bowl ts-thumb__icon"></i></ng-template>
                      </span>
                      <span class="ts-rp-dish__text">
                        <span class="ts-rp-dish__name">{{ m.name }}</span>
                        <span *ngIf="!m.isAvailable" class="ts-rp-hidden-tag"><i class="ti ti-eye-off" aria-hidden="true"></i>{{ 'APP.hidden' | translate }}</span>
                        <span *ngIf="!m.imageUrl && m.samplePhotoUrl" class="ts-rp-sample-tag" [title]="'RSP.sampleHint' | translate" role="img" [attr.aria-label]="'RSP.sampleHint' | translate" [attr.data-dish-sample]="m.id"><i class="ti ti-photo" aria-hidden="true"></i></span>
                        <span *ngIf="m.description" class="ts-muted ts-clamp2" style="display: block">{{ m.description }}</span>
                      </span>
                      <span class="ts-end-col ts-rp-dish__price">
                        <strong class="ts-num">{{ m.price | ts }}</strong>
                        <small *ngIf="m.priceBefore > m.price" class="ts-num"><s class="ts-muted">{{ m.priceBefore | ts }}</s> <span class="ts-rp-off" dir="ltr">−{{ num(m.discountPercent) }}%</span></small>
                        <small *ngIf="!(m.priceBefore > m.price)" class="ts-muted">{{ 'APP.rsNoDiscount' | translate }}</small>
                        <small *ngIf="canAdmin && dishFee(m) as f" class="ts-muted" [attr.data-dish-fee-line]="m.id">{{ 'RD.feeTitle' | translate }}: <bdi>{{ f }}</bdi></small>
                      </span>
                      <span *ngIf="canWrite" class="ts-dish__tools ts-rp-tools">
                        <label class="ts-rp-switch" [class.is-off]="!m.isAvailable" [title]="'RSP.visibleHint' | translate">
                          <input type="checkbox" role="switch" class="form-check-input" [checked]="m.isAvailable" [disabled]="busy" (change)="toggleDish(m)" [attr.aria-label]="'APP.rsDishVisible' | translate" />
                          <span>{{ (m.isAvailable ? 'APP.rsDishVisible' : 'RSP.hiddenFromCustomers') | translate }}</span>
                        </label>
                        <label class="ts-rp-tool is-blue" [title]="'RSP.photoHint' | translate">
                          <i class="ti ti-camera" aria-hidden="true"></i>{{ 'RSP.photo' | translate }}
                          <input type="file" hidden accept="image/png,image/jpeg,image/webp" (change)="uploadDishPhoto(m, $any($event.target).files); $any($event.target).value = ''" />
                        </label>
                        <button *ngIf="m.imageUrl" type="button" class="ts-rp-tool is-purple" [class.is-on]="styleFor === m.id" (click)="styleFor = styleFor === m.id ? null : m.id" [title]="'RSP.styleHint' | translate" [attr.data-dish-photo-style]="m.id"><i class="ti ti-photo-cog" aria-hidden="true"></i>{{ 'RSP.style' | translate }}</button>
                        <button type="button" class="ts-rp-tool is-green" [disabled]="busy" (click)="editDishDiscount(m)" [title]="'RSP.discountHint' | translate" [attr.data-dish-discount]="m.id"><i class="ti ti-percentage" aria-hidden="true"></i>{{ 'RSP.discount' | translate }}</button>
                        <button *ngIf="canAdmin" type="button" class="ts-rp-tool is-orange" (click)="feeCard?.openFor({ menuItemId: m.id, name: m.name })" [title]="'RSP.feeHint' | translate" [attr.data-dish-fee]="m.id"><i class="ti ti-receipt-tax" aria-hidden="true"></i>{{ 'RD.feeTitle' | translate }}</button>
                        <button type="button" class="ts-rp-tool is-grey" (click)="editDish(m)" [title]="'RSP.editHint' | translate"><i class="ti ti-edit" aria-hidden="true"></i>{{ 'APP.edit' | translate }}</button>
                        <button type="button" class="ts-rp-tool is-red" (click)="deleteDish(m)" [title]="'RSP.deleteHint' | translate"><i class="ti ti-trash" aria-hidden="true"></i>{{ 'APP.delete' | translate }}</button>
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
                  <div class="ts-menu-section__title ts-rp-section is-draft">
                    <span class="ts-rp-section__name"><strong>{{ 'APP.rsDrafts' | translate: { n: num(drafts.length) } }}</strong><small>{{ 'APP.rsDraftsHint' | translate }}</small></span>
                  </div>
                  <div *ngFor="let m of drafts" class="ts-dish ts-rp-dish is-off">
                    <span class="ts-rp-dish__text">
                      <span class="ts-rp-dish__name">{{ m.name }}</span>
                      <span *ngIf="m.section" class="ts-muted"> · {{ m.section }}</span>
                    </span>
                    <span class="ts-num ts-muted ts-rp-dish__price">{{ m.priceBefore | ts }}</span>
                    <span class="ts-dish__tools ts-rp-tools">
                      <button type="button" class="ts-rp-tool is-grey" (click)="editDish(m)" [title]="'RSP.editHint' | translate"><i class="ti ti-edit" aria-hidden="true"></i>{{ 'APP.edit' | translate }}</button>
                      <button type="button" class="ts-rp-tool is-red" (click)="deleteDish(m)" [title]="'RSP.deleteHint' | translate"><i class="ti ti-trash" aria-hidden="true"></i>{{ 'APP.delete' | translate }}</button>
                    </span>
                  </div>
                </div>
              </ts-card>
            </div>

            <!-- branches and delivery: the screens that were chips of «إدارة المطعم», the hub and the delivery areas -->
            <div role="tabpanel" class="ts-rp-panel" [hidden]="mainTab !== 'delivery'" data-panel="delivery">
              <ts-card *ngIf="canWrite" [title]="'RSP.tabDelivery' | translate" icon="ti ti-motorbike" iconBg="#e0eef9" iconColor="#2b5e91">
                <div class="ts-rp-links">
                  <a class="ts-rp-link" [routerLink]="branchesLink" data-manage="branches"><i class="ti ti-building-store" aria-hidden="true"></i><span><strong>{{ 'RD.branches' | translate }}</strong><small>{{ 'RD.hubBranchesHint' | translate }}</small></span></a>
                  <button type="button" class="ts-rp-link" (click)="branchSheet = 'delivery'" data-manage="zones"><i class="ti ti-map-2" aria-hidden="true"></i><span><strong>{{ 'RD.zonesYouDeliver' | translate }}</strong><small>{{ 'RD.hubZonesHint' | translate }}</small></span></button>
                  <button type="button" class="ts-rp-link" (click)="branchSheet = 'settings'" data-manage="settings"><i class="ti ti-adjustments" aria-hidden="true"></i><span><strong>{{ 'RD.deliverySettings' | translate }}</strong><small>{{ 'RD.hubSettingsHint' | translate }}</small></span></button>
                </div>
              </ts-card>
              <!-- delivery from branches (10 Dec 2026): setup, branches, areas on the map, settings, shift, orders -->
              <ts-rd-hub *ngIf="canWrite" [restaurantId]="id"></ts-rd-hub>
              <ts-card *ngIf="r.deliveryEnabled || canWrite" [title]="'APP.restaurantDelivery' | translate" icon="ti ti-motorbike" iconBg="#e0eef9" iconColor="#2b5e91">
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
            </div>

            <div role="tabpanel" class="ts-rp-panel" [hidden]="mainTab !== 'bookings'" data-panel="bookings">
              <ts-restaurant-bookings [restaurantId]="id"></ts-restaurant-bookings>
            </div>
          </div>

          <!-- the restaurant's details: beside the tabs on a wide screen, the «نظرة عامة» tab on a phone or tablet -->
          <aside class="ts-rp-side" data-panel="about">
            <ts-card [title]="'RSP.about' | translate" icon="ti ti-info-circle" iconBg="#f3f2f6" iconColor="#3d3c46">
              <p *ngIf="r.description" class="ts-muted" style="margin: 0 0 8px">{{ r.description }}</p>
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
              <div *ngIf="r.images?.length" class="ts-restaurant-photos">
                <a *ngFor="let p of r.images" [href]="img(p.url)" target="_blank" rel="noopener"><img [src]="img(p.url)" alt="" loading="lazy" /></a>
              </div>
            </ts-card>

            <ts-card [title]="'APP.restaurantHours' | translate" icon="ti ti-clock" iconBg="#fff1c2" iconColor="#7a5600">
              <ts-info *ngFor="let d of days" [label]="d.name" [value]="d.hours || ('APP.restaurantClosedDay' | translate)" [numeric]="false"></ts-info>
              <button *ngIf="canWrite" type="button" class="btn btn-outline-secondary ts-wide-btn" style="margin-top: 10px" (click)="sheet = 'hours'"><i class="ti ti-clock-edit"></i>{{ 'APP.rsHoursEdit' | translate }}</button>
            </ts-card>

            <!-- «رسوم Trips» of this restaurant (11 Dec 2026): a fixed amount or a percent of every order; admins only -->
            <ts-restaurant-trips-fee *ngIf="canAdmin" [r]="r" (saved)="load()"></ts-restaurant-trips-fee>

            <ts-card *ngIf="canAdmin" [title]="'RSP.visibility' | translate" icon="ti ti-star" iconBg="#ffefe2" iconColor="#b85a08">
              <button type="button" class="btn ts-wide-btn" [class.btn-primary]="!featured" [class.btn-secondary]="featured" [disabled]="busy" (click)="feature()">
                <i class="ti ti-star"></i>{{ (featured ? 'APP.restaurantFeatureMore' : 'APP.restaurantFeature') | translate }}
              </button>
              <button *ngIf="featured" type="button" class="btn btn-outline-secondary ts-wide-btn" [disabled]="busy" (click)="unfeature()" style="margin-top: 10px">
                <i class="ti ti-star-off"></i>{{ 'APP.restaurantUnfeature' | translate }}
              </button>
              <button type="button" class="btn ts-wide-btn" [class.btn-outline-danger]="!r.isBlocked" [class.btn-secondary]="r.isBlocked" [disabled]="busy" (click)="toggleBlocked()" style="margin-top: 10px">
                <i class="ti" [class.ti-eye-off]="!r.isBlocked" [class.ti-eye]="r.isBlocked"></i>{{ (r.isBlocked ? 'APP.restaurantShow' : 'APP.restaurantHide') | translate }}
              </button>
              <p class="ts-muted" style="margin-top: 8px; font-size: 12px">{{ 'RSP.hideHint' | translate }}</p>
            </ts-card>

            <!-- «سجل المنتج» (24 Dec 2026): who added the restaurant and everything done to it -->
            <ts-item-operations *ngIf="!vendor" type="restaurant" [id]="id"></ts-item-operations>
          </aside>
        </div>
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
      .ts-thumb img { width: 100%; height: 100%; object-fit: cover; }
      .ts-restaurant-photos { display: flex; gap: 8px; overflow-x: auto; margin-top: 10px; padding-bottom: 4px; }
      .ts-restaurant-photos img { width: 96px; height: 72px; object-fit: cover; border-radius: 10px; display: block; }

      /* the header: the cover, and over its lower edge a card with the logo, the name, the state and the main buttons */
      .ts-rp-cover { width: 100%; height: 200px; object-fit: cover; border-radius: 22px; display: block; }
      .ts-rp-head { position: relative; display: flex; flex-wrap: wrap; align-items: center; gap: 14px 18px; padding: 18px 20px; background: #fff; border: 1px solid #ece4d6; border-radius: 20px; box-shadow: 0 2px 10px rgba(58, 31, 16, 0.06); }
      .ts-rp-hero.has-cover .ts-rp-head { margin: -60px 20px 0; }
      .ts-rp-logo { width: 72px; height: 72px; flex: none; border-radius: 18px; overflow: hidden; background: #ffefe2; color: #e8740f; display: inline-flex; align-items: center; justify-content: center; font-size: 32px; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0, 0, 0, 0.12); }
      .ts-rp-logo img { width: 100%; height: 100%; object-fit: contain; background: #fff; }
      .ts-rp-head__text { flex: 1 1 280px; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
      .ts-rp-head__name { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .ts-rp-head__name h2 { margin: 0; font-size: 24px; font-weight: 700; color: #22222a; overflow-wrap: anywhere; }
      .ts-rp-meta { display: flex; flex-wrap: wrap; gap: 6px; }
      .ts-rp-chip { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 8px; background: #f3f2f6; color: #3d3c46; font-size: 13px; }
      .ts-rp-chip i { font-size: 16px; }
      .ts-rp-chip.is-blue { background: #e0eef9; color: #2b5e91; }
      .ts-rp-chip.is-green { background: #e3f2e2; color: #2e6b3f; }
      .ts-rp-head__actions { display: flex; flex-wrap: wrap; gap: 8px; }
      .ts-rp-head__actions .btn { min-height: 44px; display: inline-flex; align-items: center; gap: 6px; }

      /* «جاهز للنشر؟»: what publishing needs, each with a tick */
      .ts-rp-ready { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 20px; padding: 12px 18px; border-radius: 16px; background: #fff1c2; color: #7a5600; font-size: 14px; }
      .ts-rp-ready.is-ok { background: #e3f2e2; color: #2e6b3f; }
      .ts-rp-ready__item { display: inline-flex; align-items: center; gap: 6px; opacity: 0.75; }
      .ts-rp-ready__item.is-done { opacity: 1; font-weight: 600; }
      .ts-rp-ready p { flex: 1 1 100%; margin: 0; font-size: 13px; }

      /* the tabs */
      .ts-rp-tabs { display: flex; gap: 4px; padding: 6px; background: #fff; border: 1px solid #ece4d6; border-radius: 16px; overflow-x: auto; scrollbar-width: none; }
      .ts-rp-tab { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px; border: 0; border-radius: 12px; background: transparent; color: #55535e; font-weight: 600; font-size: 14px; white-space: nowrap; }
      .ts-rp-tab:hover { background: #f3f2f6; }
      .ts-rp-tab.is-on { background: #ffefe2; color: #b85a08; }

      .ts-rp-body { display: flex; align-items: flex-start; gap: 16px; }
      .ts-rp-main { flex: 1 1 0; min-width: 0; }
      .ts-rp-panel { display: flex; flex-direction: column; gap: 14px; }
      .ts-rp-side { flex: 0 0 320px; min-width: 0; display: flex; flex-direction: column; gap: 14px; }
      /* a phone or a tablet: one column, the details are the «نظرة عامة» tab */
      @media (max-width: 1279.98px) {
        .ts-rp-side { display: none; flex: 1 1 auto; }
        .ts-rp.is-tab-about .ts-rp-side { display: flex; }
        .ts-rp.is-tab-about .ts-rp-main { display: none; }
      }
      @media (min-width: 1280px) {
        .ts-rp-tab--about { display: none; }
      }

      /* what each dish button does */
      .ts-rp-legend { background: #fff; border: 1px solid #ece4d6; border-radius: 16px; padding: 0 16px; }
      .ts-rp-legend summary { display: flex; align-items: center; gap: 8px; min-height: 48px; cursor: pointer; font-weight: 700; color: #b85a08; }
      .ts-rp-legend summary i { font-size: 20px; }
      .ts-rp-legend__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(220px, 100%), 1fr)); gap: 12px; padding: 4px 0 16px; }
      .ts-rp-legend__item { display: flex; gap: 10px; align-items: flex-start; }
      .ts-rp-legend__item strong { display: block; font-size: 14px; }
      .ts-rp-legend__item small { display: block; font-size: 12px; color: #6e6c78; line-height: 1.5; }
      .ts-rp-legend__icon { width: 36px; height: 36px; flex: none; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center; font-size: 19px; }

      /* the colours of the buttons: the same in the legend, on a section and on a dish */
      .is-blue.ts-rp-tool, .is-blue.ts-rp-legend__icon { background: #e0eef9; color: #2b5e91; }
      .is-purple.ts-rp-tool, .is-purple.ts-rp-legend__icon { background: #efe7fb; color: #5b33a0; }
      .is-green.ts-rp-tool, .is-green.ts-rp-legend__icon { background: #e3f2e2; color: #2e6b3f; }
      .is-orange.ts-rp-tool, .is-orange.ts-rp-legend__icon { background: #ffefe2; color: #b85a08; }
      .is-grey.ts-rp-tool, .is-grey.ts-rp-legend__icon { background: #f3f2f6; color: #3d3c46; }
      .is-red.ts-rp-tool, .is-red.ts-rp-legend__icon { background: #fef3f2; color: #b42318; }
      .is-plain.ts-rp-tool { background: #fff; color: #3d3c46; border: 1px solid #e3dccf; }

      .ts-rp-toolbar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
      .ts-rp-toolbar .btn { min-height: 44px; display: inline-flex; align-items: center; gap: 6px; }
      .ts-rp-toolbar .btn-primary { margin-inline-start: auto; }

      /* a section: a peach band with its icon, its name and its buttons */
      .ts-menu-section + .ts-menu-section { margin-top: 16px; }
      .ts-rp-section { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px; border-radius: 14px; background: #fff6ee; margin-bottom: 4px; }
      .ts-rp-section.is-draft { background: #fff1c2; }
      .ts-rp-section__name { flex: 1 1 140px; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
      .ts-rp-section__name strong { font-size: 16px; }
      .ts-rp-section__name small { font-size: 12px; color: #6e6c78; font-weight: 400; }
      .ts-rp-section__tools { display: flex; flex-wrap: wrap; gap: 6px; }
      .ts-rp-section__name.is-clickable { cursor: pointer; }
      .ts-rp-fold { width: 36px; height: 36px; flex: none; display: inline-flex; align-items: center; justify-content: center; border: 1px solid #f0dcc8; border-radius: 10px; background: #fff; color: #b85a08; font-size: 20px; cursor: pointer; }
      .ts-rp-fold i { transition: transform 0.15s; }
      .ts-rp-fold.is-closed i { transform: rotate(90deg); }
      .ts-rp-fold:hover { background: #ffefe2; }
      .ts-rp-fold-all { display: flex; justify-content: flex-end; gap: 4px; margin: -6px 0 6px; }
      .ts-rp-fold-all .btn { display: inline-flex; align-items: center; gap: 4px; }
      .ts-section-icon { width: 40px; height: 40px; flex: none; border-radius: 50%; border: 2px solid #e8740f; background: #fff; color: #e8740f; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; padding: 0; }
      .ts-section-icon:disabled { opacity: 1; cursor: default; }
      .ts-section-icon:not(:disabled):hover { background: #e8740f; color: #fff; }

      /* a button with its name: an icon alone left people guessing (20 Dec 2026) */
      .ts-rp-tool { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; padding: 0 12px; border: 0; border-radius: 10px; font-size: 13px; font-weight: 600; line-height: 1.2; cursor: pointer; white-space: nowrap; margin: 0; }
      .ts-rp-tool i { font-size: 17px; }
      .ts-rp-tool:hover:not(:disabled) { filter: brightness(0.95); }
      .ts-rp-tool.is-on { box-shadow: inset 0 0 0 2px currentColor; }
      .ts-rp-tool:disabled { opacity: 0.6; cursor: default; }

      /* a dish: its picture, name, price, and under them its buttons */
      .ts-rp-dish { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 10px 14px; padding: 14px 4px; border-top: 1px solid #f0e9dc; }
      .ts-rp-dish.is-off { opacity: 1; background: #faf9fb; }
      .ts-rp-dish.is-off .ts-rp-dish__img, .ts-rp-dish.is-off .ts-rp-dish__text { opacity: 0.6; }
      .ts-rp-dish__img { width: 64px; height: 64px; flex: none; border-radius: 14px; overflow: hidden; }
      .ts-rp-dish__text { flex: 1 1 200px; min-width: 0; overflow-wrap: anywhere; }
      .ts-rp-dish__name { display: block; font-weight: 700; font-size: 15px; color: #22222a; }
      .ts-rp-sample-tag { display: inline-flex; align-items: center; gap: 4px; margin-top: 2px; padding: 1px 8px; border-radius: 999px; background: #e9effb; color: #1e3a6e; font-size: 12px; }
      .ts-rp-hidden-tag { display: inline-flex; align-items: center; gap: 4px; margin-top: 2px; padding: 1px 8px; border-radius: 999px; background: #f3f2f6; color: #6e6c78; font-size: 12px; }
      .ts-rp-dish__price { min-width: 96px; }
      .ts-rp-dish__price strong { font-size: 17px; }
      .ts-rp-off { display: inline-block; padding: 1px 7px; border-radius: 999px; background: #e3f2e2; color: #2e6b3f; font-weight: 700; }
      .ts-rp-tools { flex: 1 1 100%; display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
      .ts-rp-switch { display: inline-flex; align-items: center; gap: 8px; min-height: 36px; padding: 0 12px; margin: 0; border-radius: 10px; background: #e3f2e2; color: #2e6b3f; font-size: 13px; font-weight: 600; cursor: pointer; }
      .ts-rp-switch.is-off { background: #f3f2f6; color: #6e6c78; }
      .ts-rp-switch .form-check-input { margin: 0; cursor: pointer; float: none; }

      /* branches and delivery: each screen a row with a line on what it is for */
      .ts-rp-links { display: flex; flex-direction: column; gap: 8px; }
      .ts-rp-link { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 8px 12px; border: 1px solid #e9e6ee; border-radius: 12px; background: #fff; color: #22222a; text-align: start; text-decoration: none; width: 100%; }
      .ts-rp-link:hover { background: #f5f9fd; border-color: #b9d3ea; color: #22222a; }
      .ts-rp-link i { width: 38px; height: 38px; flex: none; border-radius: 10px; background: #e0eef9; color: #2b5e91; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; }
      .ts-rp-link span { display: flex; flex-direction: column; min-width: 0; }
      .ts-rp-link small { color: #6e6c78; font-size: 12px; }

      .ts-icon-picker { border: 1px solid var(--ts-line, #eee); border-radius: 14px; padding: 10px 12px; margin: 6px 0 8px; background: #fffaf6; }
      .ts-icon-picker__hint { font-weight: 400; font-size: 13px; margin-bottom: 8px; }
      .ts-icon-picker__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 8px; }
      .ts-icon-choice { display: flex; flex-direction: column; align-items: center; gap: 4px; border: 1px solid var(--ts-line, #eee); border-radius: 12px; background: #fff; padding: 8px 4px; font-size: 12px; line-height: 1.3; }
      .ts-icon-choice i { font-size: 24px; color: #e8740f; }
      .ts-icon-choice.is-on { border: 2px solid #e8740f; background: #fff0e5; font-weight: 700; }

      /* a phone: a smaller header, the main buttons full width, and a dish's buttons in a grid of three */
      @media (max-width: 575.98px) {
        .ts-rp-cover { height: 130px; border-radius: 16px; }
        .ts-rp-hero.has-cover .ts-rp-head { margin: -36px 10px 0; }
        .ts-rp-head { padding: 14px; gap: 12px; }
        .ts-rp-logo { width: 56px; height: 56px; font-size: 26px; }
        .ts-rp-head__text { flex: 1 1 0; }
        .ts-rp-head__name h2 { font-size: 20px; }
        .ts-rp-head__actions { flex: 1 1 100%; }
        .ts-rp-head__actions .btn { flex: 1 1 0; justify-content: center; padding-inline: 8px; font-size: 13px; white-space: nowrap; }
        .ts-rp-toolbar .btn { flex: 1 1 calc(50% - 4px); justify-content: center; padding-inline: 8px; font-size: 13px; }
        .ts-rp-toolbar .btn-primary { order: -1; flex-basis: 100%; }
        .ts-rp-section__tools { flex: 1 1 100%; }
        .ts-rp-section__tools .ts-rp-tool { flex: 1 1 0; justify-content: center; padding-inline: 6px; }
        .ts-rp-dish__price { min-width: 0; flex: 1 1 100%; flex-direction: row; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; }
        .ts-rp-tools { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); }
        .ts-rp-tools .ts-rp-switch { grid-column: 1 / -1; min-height: 44px; justify-content: space-between; }
        .ts-rp-tools .ts-rp-tool { flex-direction: column; justify-content: center; gap: 2px; min-height: 52px; padding: 4px; white-space: normal; text-align: center; }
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

  /** Sections folded on this page (by name; '' is «أصناف تانية»); a long menu starts folded. */
  private closed = new Set<string>();
  private foldedFor: number | null = null;
  /** A menu with more dishes than this starts with every section closed. */
  static readonly FOLD_ABOVE = 12;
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

  /** The page's tab (20 Dec 2026). «نظرة عامة» is the details column, a tab only on a phone or a tablet. */
  tab: 'about' | 'menu' | 'delivery' | 'bookings' = 'menu';
  readonly tabs: { key: 'about' | 'menu' | 'delivery' | 'bookings'; label: string; icon: string }[] = [
    { key: 'about', label: 'RSP.tabAbout', icon: 'ti-info-circle' },
    { key: 'menu', label: 'APP.restaurantMenu', icon: 'ti-tools-kitchen-2' },
    { key: 'delivery', label: 'RSP.tabDelivery', icon: 'ti-motorbike' },
    { key: 'bookings', label: 'RSP.tabBookings', icon: 'ti-calendar-event' }
  ];

  /** The tab of the main column: on a wide screen the details stay beside it, so «نظرة عامة» shows the menu. */
  get mainTab(): string {
    return this.tab === 'about' ? 'menu' : this.tab;
  }

  /** «كل زرار جنب الصنف بيعمل إيه»: open on a computer, folded on a phone. */
  legendOpen = typeof window === 'undefined' || window.innerWidth >= 768;

  /** The dish buttons, in their order and colours, with a line on what each does («رسوم Trips» for admins). */
  get legend(): { label: string; hint: string; icon: string; tone: string }[] {
    return [
      { label: 'APP.rsDishVisible', hint: 'RSP.visibleHint', icon: 'ti-eye', tone: 'green' },
      { label: 'RSP.photo', hint: 'RSP.photoHint', icon: 'ti-camera', tone: 'blue' },
      { label: 'RSP.style', hint: 'RSP.styleHint', icon: 'ti-photo-cog', tone: 'purple' },
      { label: 'RSP.discount', hint: 'RSP.discountHint', icon: 'ti-percentage', tone: 'green' },
      ...(this.canAdmin ? [{ label: 'RD.feeTitle', hint: 'RSP.feeHint', icon: 'ti-receipt-tax', tone: 'orange' }] : []),
      { label: 'APP.edit', hint: 'RSP.editHint', icon: 'ti-edit', tone: 'grey' },
      { label: 'APP.delete', hint: 'RSP.deleteHint', icon: 'ti-trash', tone: 'red' }
    ];
  }

  /** «جاهز للنشر؟»: each thing publishing needs, ticked when it is there. */
  get readyChecks(): { label: string; done: boolean }[] {
    const r = this.r;
    return [
      { label: 'RSP.readyData', done: !!r },
      { label: 'RSP.readyHours', done: !!(r?.openingHours ?? []).length },
      { label: 'RSP.readyDish', done: !!(r?.menu ?? []).some((m) => m.isAvailable && !m.isDraft) }
    ];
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

  /** A logo that did not open: the restaurant icon shows in its place. */
  readonly brokenImages = new Set<string>();

  get logo(): string | null {
    const src = mediaUrl(this.r?.logoUrl);
    return src && !this.brokenImages.has(src) ? src : null;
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
    if (this.foldedFor !== this.id) {
      // first look at this restaurant: a long menu shows its sections only
      this.foldedFor = this.id;
      const dishes = this.sections.reduce((n, s) => n + s.items.length, 0);
      this.closed = new Set(this.sections.length > 1 && dishes > RestaurantComponent.FOLD_ABOVE ? this.sections.map((s) => s.name) : []);
    }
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

  isClosed(section: string): boolean {
    return this.closed.has(section);
  }

  toggleSection(section: string): void {
    if (this.closed.has(section)) this.closed.delete(section);
    else this.closed.add(section);
  }

  openSection(section: string): void {
    this.closed.delete(section);
  }

  setAllOpen(open: boolean): void {
    this.closed = new Set(open ? [] : this.sections.map((s) => s.name));
  }

  /**
   * The discount the whole menu has: every section has the same «خصم القسم» and every dish without a section has that
   * discount; null otherwise.
   */
  menuDiscount(): { percent: number } | null {
    const named = this.sections.filter((s) => s.name);
    const loose = this.sections.find((s) => !s.name)?.items ?? [];
    if (!named.length && !loose.length) return null;
    const percents = new Set<number>([
      ...named.map((s) => this.sectionDiscount(s.name) ?? -1),
      ...loose.map((m) => (m.priceBefore > m.price ? m.discountPercent : 0))
    ]);
    if (percents.size !== 1) return null;
    const [p] = [...percents];
    return p < 0 ? null : { percent: p };
  }

  /**
   * «خصم المنيو كله» (owner, 21 Dec 2026): one discount on every dish of the menu. Every section gets it as its «خصم القسم»
   * (one call; the server reprices the section's dishes) and each dish without a section gets that price. It replaces
   * the section and dish discounts set before.
   */
  async editMenuDiscount(): Promise<void> {
    const minimum = this.r?.minimumDiscountPercent ?? 20;
    const current = this.menuDiscount();
    const v = await this.dialogs.ask({
      title: this.text.tr('RSP.menuDiscountTitle'),
      label: this.text.tr('RSP.menuDiscountLabel', { n: fmtNum(minimum) }),
      initial: current == null ? '' : String(current.percent),
      lines: 1,
      number: true
    });
    if (v == null) return;
    const percent = parseAmount(v);
    if (percent == null || percent < 0 || percent + 0.005 < minimum || percent > 90) {
      this.text.showError(this.text.tr('RSP.menuDiscountRange', { n: fmtNum(minimum) }));
      return;
    }
    const named = this.sections.filter((s) => s.name).map((s) => s.name);
    const loose = (this.sections.find((s) => !s.name)?.items ?? []).filter((m) => m.priceBefore > 0);
    const calls: Observable<unknown>[] = [
      ...(named.length ? [this.api.setSectionDiscounts(this.id, named.map((section) => ({ section, discountPercent: percent })))] : []),
      ...loose.map((m) => this.api.updateDish(this.id, m.id, { ...dishRequest(m), price: tripsPriceFor(m.priceBefore, percent, minimum) }))
    ];
    if (!calls.length) return;
    this.busy = true;
    concat(...calls)
      .pipe(toArray())
      .subscribe({
        next: () => {
          this.busy = false;
          this.text.showDone(this.text.tr('RSP.menuDiscountDone', { n: fmtNum(percent) }));
          this.load();
        },
        error: (e) => {
          this.busy = false;
          this.text.showError(e);
          this.load();
        }
      });
  }
}
