import { Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { ChipBarComponent } from '../ui/lists';
import { SwitchRowComponent } from '../ui/controls';
import { StaffDialogs } from '../ui/dialogs';
import { P, StaffSession } from '../core/session';
import { ApiError } from '../core/staff-http';
import { fmtNum } from '../core/format';
import { FORM_KIT, Picked, intOf } from '../forms/form-kit';
import { CUISINE_KEYS, RestaurantRequest, RestaurantsApi, StaffRestaurant, cuisineLabel, restaurantRequest, restaurantsBase } from './restaurants-api';
import { LatLng, isShortMapLink, latLngInMapLink, mapLinkOf } from './map-link';

/** The backend's limits (StaffRestaurantService): 10 MB a file, 5 register pages, 20 photos. */
export const RESTAURANT_MAX_MB = 10;
export const RESTAURANT_MAX_REGISTER = 5;
export const RESTAURANT_MAX_PHOTOS = 20;

/** What the map link field says about what was pasted. */
export type MapLinkState = 'empty' | 'found' | 'short' | 'invalid';

export function mapLinkState(text: string | null | undefined): MapLinkState {
  const t = (text ?? '').trim();
  if (!t) return 'empty';
  if (latLngInMapLink(t)) return 'found';
  return isShortMapLink(t) ? 'short' : 'invalid';
}

/** A page of the commercial register: a picture or a PDF, up to 10 MB. */
export function isRegisterFile(f: File): boolean {
  return /^(image\/(png|jpe?g|webp)|application\/pdf)$/.test(f.type) && f.size <= RESTAURANT_MAX_MB * 1024 * 1024;
}

/**
 * a-restaurant-form / v-restaurant-form (6 Dec 2026, the owner: restaurants under the products, managed like outings):
 * the fields of StaffRestaurantRequest, the Google Maps link that gives the place, and the logo, the photos of the place
 * and the commercial register, sent with POST …/files after the restaurant is saved. An admin picks the partner company
 * of a new restaurant; a vendor always adds to its own.
 */
@Component({
  selector: 'ts-restaurant-form',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, ...FORM_KIT, ChipBarComponent, SwitchRowComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="(id ? 'APP.rsEditTitle' : 'APP.rsNew') | translate" [subtitle]="saved?.name || null"></ts-appbar>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="loadError" [error]="loadError" (retry)="load()"></ts-error>
      <ng-container *ngIf="!loading && !loadError">
        <ts-form-section [title]="'APP.rsDetails' | translate" icon="ti ti-tools-kitchen-2">
          <ts-option-field
            *ngIf="pickCompany"
            name="companyId"
            [label]="'APP.rsCompany' | translate"
            source="vendors"
            [required]="true"
            [(value)]="company"
          ></ts-option-field>
          <p *ngIf="pickCompany" class="ts-muted" style="margin: -4px 0 10px; font-size: 12px">{{ 'APP.rsCompanyHint' | translate }}</p>
          <ts-field name="name" [label]="'APP.rsName' | translate" [required]="true" [error]="nameError" [(value)]="f.name" (valueChange)="nameError = null"></ts-field>
          <ts-field name="description" [label]="'APP.rsDescription' | translate" [lines]="3" [hint]="'APP.optional' | translate" [(value)]="f.description"></ts-field>
          <ts-field name="phone" [label]="'APP.rsPhone' | translate" type="tel" [hint]="'APP.optional' | translate" [(value)]="f.phone"></ts-field>
          <div class="ts-field">
            <span>{{ 'APP.rsCuisines' | translate }}</span>
            <ts-chipbar [wrap]="true" [items]="cuisineChips()" [selected]="cuisines" (tap)="toggleCuisine($event)"></ts-chipbar>
            <small class="ts-muted">{{ 'APP.rsCuisinesHint' | translate }}</small>
            <button type="button" class="btn btn-link" style="padding: 0; align-self: flex-start" (click)="addCuisine()"><i class="ti ti-plus"></i>{{ 'APP.rsCuisineOther' | translate }}</button>
          </div>
        </ts-form-section>

        <ts-form-section [title]="'APP.rsPlace' | translate" icon="ti ti-map-pin" kind="place">
          <ts-field name="area" [label]="'APP.rsArea' | translate" [hint]="'APP.rsAreaHint' | translate" [required]="true" [error]="areaError" [(value)]="f.area" (valueChange)="areaError = null"></ts-field>
          <div class="ts-two">
            <ts-field name="city" [label]="'APP.city' | translate" [hint]="'APP.optional' | translate" [(value)]="f.city"></ts-field>
            <ts-field name="address" [label]="'APP.address' | translate" [hint]="'APP.optional' | translate" [(value)]="f.address"></ts-field>
          </div>
          <p class="ts-muted" style="font-size: 12px">{{ 'APP.rsLocationHint' | translate }}</p>
          <ts-field name="latitude" [label]="'APP.rsMapLink' | translate" type="url" [hint]="'APP.rsMapLinkHint' | translate" [error]="mapError" [(value)]="f.mapLink" (valueChange)="mapError = null"></ts-field>
          <ng-container [ngSwitch]="mapState">
            <p *ngSwitchCase="'found'" class="ts-map-ok"><i class="ti ti-circle-check"></i>{{ 'APP.rsMapFound' | translate }} <span class="ts-num ts-muted">({{ place?.lat }}, {{ place?.lng }})</span></p>
            <p *ngSwitchCase="'short'" class="ts-map-bad"><i class="ti ti-alert-circle"></i>{{ 'APP.rsMapShortLink' | translate }}</p>
            <p *ngSwitchCase="'invalid'" class="ts-map-bad"><i class="ti ti-alert-circle"></i>{{ 'APP.rsMapLinkInvalid' | translate }}</p>
          </ng-container>
        </ts-form-section>

        <ts-form-section [title]="'APP.rsPictures' | translate" [subtitle]="'APP.rsPicturesHint' | translate" icon="ti ti-photo" kind="media">
          <h3 class="ts-group-label">{{ 'APP.vendorLogo' | translate }}</h3>
          <ts-images-field
            [multiple]="false"
            [cover]="false"
            [maxMb]="maxMb"
            [(files)]="logoFiles"
            [existing]="logoUrl ? [logoUrl] : []"
            (removeExisting)="logoUrl = null"
          ></ts-images-field>
          <h3 class="ts-group-label">{{ 'APP.rsPhotos' | translate }}</h3>
          <p class="ts-muted" style="font-size: 12px">{{ 'APP.rsPhotosHint' | translate }}</p>
          <ts-images-field
            [maxMb]="maxMb"
            [(files)]="photoFiles"
            [existing]="savedPhotos()"
            [existingIds]="savedPhotoIds()"
            (removeExisting)="removePhoto($event)"
          ></ts-images-field>
          <h3 class="ts-group-label">{{ 'APP.commercialRegister' | translate }}</h3>
          <p *ngIf="(saved?.commercialDocuments ?? 0) > 0" class="ts-muted" style="font-size: 12px">
            <i class="ti ti-file-check"></i> {{ 'APP.rsRegisterSaved' | translate: { n: num(saved?.commercialDocuments) } }}
          </p>
          <div class="ts-register-files">
            <span *ngFor="let d of registerFiles; let i = index" class="ts-register-file">
              <i class="ti" [class.ti-file-type-pdf]="d.type === 'application/pdf'" [class.ti-photo]="d.type !== 'application/pdf'"></i>
              <span class="ts-grow ts-clamp1">{{ d.name }}</span>
              <button type="button" class="ts-icon-btn" (click)="registerFiles.splice(i, 1)" [attr.aria-label]="'APP.remove' | translate"><i class="ti ti-x"></i></button>
            </span>
          </div>
          <label *ngIf="registerFiles.length < maxRegister" class="btn btn-secondary" style="margin-top: 6px">
            <i class="ti ti-upload"></i>{{ 'APP.rsRegisterPick' | translate }}
            <input type="file" hidden accept="image/png,image/jpeg,image/webp,application/pdf" multiple (change)="addRegister($any($event.target).files); $any($event.target).value = ''" />
          </label>
          <p *ngIf="registerError" class="ts-map-bad" role="alert"><i class="ti ti-alert-circle"></i>{{ registerError }}</p>
        </ts-form-section>

        <ts-form-section [title]="'APP.rsBookingSettings' | translate" [subtitle]="'APP.rsBookingSettingsHint' | translate" icon="ti ti-armchair" kind="schedule">
          <ts-switch-row [title]="'APP.rsDineIn' | translate" [subtitle]="'APP.rsDineInHint' | translate" [(value)]="f.acceptsDineIn"></ts-switch-row>
          <div class="ts-two">
            <ts-field name="slotMinutes" [label]="'APP.rsSlotMinutes' | translate" [number]="true" [suffix]="'APP.rsMinutes' | translate" [(value)]="f.slotMinutes"></ts-field>
            <ts-field name="seatsPerSlot" [label]="'APP.rsSeatsPerSlot' | translate" [number]="true" [(value)]="f.seatsPerSlot"></ts-field>
          </div>
          <div class="ts-two">
            <ts-field name="maxPartySize" [label]="'APP.rsMaxParty' | translate" [number]="true" [(value)]="f.maxPartySize"></ts-field>
            <ts-field name="bookingDaysAhead" [label]="'APP.rsDaysAhead' | translate" [number]="true" [suffix]="'APP.rsDays' | translate" [(value)]="f.bookingDaysAhead"></ts-field>
          </div>
          <div class="ts-two">
            <ts-field name="minNoticeMinutes" [label]="'APP.rsMinNotice' | translate" [number]="true" [suffix]="'APP.rsMinutes' | translate" [(value)]="f.minNoticeMinutes"></ts-field>
            <ts-field name="ticketValidBeforeMinutes" [label]="'APP.rsValidBefore' | translate" [number]="true" [suffix]="'APP.rsMinutes' | translate" [(value)]="f.validBefore"></ts-field>
          </div>
          <ts-field name="ticketValidAfterMinutes" [label]="'APP.rsValidAfter' | translate" [number]="true" [suffix]="'APP.rsMinutes' | translate" [(value)]="f.validAfter"></ts-field>
        </ts-form-section>

        <div class="ts-sticky-foot">
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="save()">
            <i *ngIf="busy" class="pi pi-spin pi-spinner"></i>{{ (id ? 'APP.saveChanges' : 'APP.save') | translate }}
          </button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .ts-map-ok, .ts-map-bad { display: flex; gap: 6px; align-items: center; font-size: 12px; margin: -4px 0 8px; }
      .ts-map-ok { color: var(--ts-ok-ink, #1e8e5a); }
      .ts-map-bad { color: var(--ts-danger-ink, #c0392b); }
      .ts-register-files { display: flex; flex-direction: column; gap: 6px; }
      .ts-register-file { display: flex; align-items: center; gap: 8px; padding: 6px 10px; border: 1px solid var(--ts-line); border-radius: 10px; }
      .ts-clamp1 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    `
  ]
})
export class RestaurantFormComponent implements OnInit {
  private readonly api = inject(RestaurantsApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly session = inject(StaffSession);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  readonly maxMb = RESTAURANT_MAX_MB;
  readonly maxRegister = RESTAURANT_MAX_REGISTER;
  num = fmtNum;

  id: number | null = null;
  /** The latest copy from the server: a new restaurant saved once (its files may have failed) is updated next time. */
  saved: StaffRestaurant | null = null;
  loading = false;
  loadError: unknown = null;
  busy = false;
  company: Picked | null = null;
  f = {
    name: '',
    description: '',
    phone: '',
    area: '',
    city: '',
    address: '',
    mapLink: '',
    acceptsDineIn: true,
    slotMinutes: '',
    seatsPerSlot: '',
    maxPartySize: '',
    bookingDaysAhead: '',
    minNoticeMinutes: '',
    validBefore: '',
    validAfter: ''
  };
  cuisines: string[] = [];
  logoUrl: string | null = null;
  logoFiles: File[] = [];
  photoFiles: File[] = [];
  registerFiles: File[] = [];
  registerError = '';
  nameError: string | null = null;
  areaError: string | null = null;
  mapError: string | null = null;

  get vendor(): boolean {
    return this.session.isVendor;
  }

  /** An admin names the company of a new restaurant (POST takes companyId); a vendor's is its own. */
  get pickCompany(): boolean {
    return !this.vendor && !this.id && !this.saved;
  }

  get mapState(): MapLinkState {
    return mapLinkState(this.f.mapLink);
  }

  get place(): LatLng | null {
    return latLngInMapLink(this.f.mapLink);
  }

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    this.id = id ? +id : null;
    if (this.id) this.load();
  }

  load(): void {
    if (!this.id) return;
    this.loading = true;
    this.loadError = null;
    this.api.get(this.id).subscribe({
      next: (r) => {
        this.fill(r);
        this.loading = false;
      },
      error: (e) => {
        this.loadError = e;
        this.loading = false;
      }
    });
  }

  /** The form from the restaurant as saved. */
  fill(r: StaffRestaurant): void {
    this.saved = r;
    const s = (v: number | null | undefined) => (v == null ? '' : String(v));
    this.f = {
      name: r.name ?? '',
      description: r.description ?? '',
      phone: r.phone ?? '',
      area: r.area ?? '',
      city: r.city ?? '',
      address: r.address ?? '',
      mapLink: r.latitude != null && r.longitude != null ? mapLinkOf(r.latitude, r.longitude) : '',
      acceptsDineIn: r.acceptsDineIn ?? true,
      slotMinutes: s(r.slotMinutes),
      seatsPerSlot: s(r.seatsPerSlot),
      maxPartySize: s(r.maxPartySize),
      bookingDaysAhead: s(r.bookingDaysAhead),
      minNoticeMinutes: s(r.minNoticeMinutes),
      validBefore: s(r.ticketValidBeforeMinutes),
      validAfter: s(r.ticketValidAfterMinutes)
    };
    this.cuisines = [...(r.cuisines ?? [])];
    this.logoUrl = r.logoUrl ?? null;
  }

  cuisineChips() {
    const keys = [...CUISINE_KEYS, ...this.cuisines.filter((c) => !(CUISINE_KEYS as readonly string[]).includes(c))];
    return keys.map((k) => ({ key: k, label: cuisineLabel(k, (x) => this.text.tr(x)) }));
  }

  toggleCuisine(key: string): void {
    this.cuisines = this.cuisines.includes(key) ? this.cuisines.filter((c) => c !== key) : [...this.cuisines, key];
  }

  async addCuisine(): Promise<void> {
    const v = await this.dialogs.ask({ title: this.text.tr('APP.rsCuisineOther'), label: this.text.tr('APP.rsCuisines'), lines: 1 });
    const c = (v ?? '').trim().toLowerCase().replace(/,/g, ' ');
    if (c && c.length <= 30 && !this.cuisines.includes(c)) this.cuisines = [...this.cuisines, c];
  }

  savedPhotos(): string[] {
    return (this.saved?.images ?? []).map((i) => i.url);
  }

  savedPhotoIds(): number[] {
    return (this.saved?.images ?? []).map((i) => i.id);
  }

  /** A saved photo goes at once (DELETE …/images/{id}), after a yes. */
  async removePhoto(index: number): Promise<void> {
    const image = this.saved?.images?.[index];
    if (!image || !this.saved) return;
    const ok = await this.dialogs.confirm({
      title: this.text.tr('APP.rsPhotos'),
      message: this.text.tr('APP.rsPhotoDeleteQ'),
      confirm: this.text.tr('APP.delete'),
      danger: true
    });
    if (!ok) return;
    this.busy = true;
    this.api.deleteImage(this.saved.id, image.id).subscribe({
      next: (r) => {
        this.busy = false;
        // only the photos and the cover change; what was typed stays
        this.saved = { ...this.saved!, images: r.images ?? [], coverImageUrl: r.coverImageUrl };
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }

  addRegister(list: FileList | null): void {
    this.registerError = '';
    const all = Array.from(list ?? []);
    const ok = all.filter(isRegisterFile);
    if (ok.length < all.length) this.registerError = this.text.tr('APP.rsRegisterRejected', { mb: this.maxMb });
    const room = this.maxRegister - this.registerFiles.length;
    if (ok.length > room) this.registerError = this.text.tr('APP.rsRegisterMax');
    this.registerFiles = [...this.registerFiles, ...ok.slice(0, Math.max(room, 0))];
  }

  /** The request: the restaurant as saved (the PUT replaces every field) with the form's values. */
  body(place: LatLng | null): RestaurantRequest {
    const t = (v: string) => (v.trim() ? v.trim() : null);
    const base: RestaurantRequest = this.saved
      ? restaurantRequest(this.saved)
      : { name: '', cuisines: [], area: '', acceptsDineIn: true };
    return {
      ...base,
      ...(this.pickCompany ? { companyId: this.company ? +this.company.id : null } : {}),
      name: this.f.name.trim(),
      description: t(this.f.description),
      phone: t(this.f.phone),
      cuisines: [...this.cuisines],
      area: this.f.area.trim(),
      city: t(this.f.city),
      address: t(this.f.address),
      latitude: place?.lat ?? null,
      longitude: place?.lng ?? null,
      logoUrl: this.logoUrl,
      // the cover is the first photo of the place (the server sets it); kept as it is
      coverImageUrl: this.saved?.coverImageUrl ?? null,
      acceptsDineIn: this.f.acceptsDineIn,
      slotMinutes: intOf(this.f.slotMinutes),
      seatsPerSlot: intOf(this.f.seatsPerSlot),
      maxPartySize: intOf(this.f.maxPartySize),
      bookingDaysAhead: intOf(this.f.bookingDaysAhead),
      minNoticeMinutes: intOf(this.f.minNoticeMinutes),
      ticketValidBeforeMinutes: intOf(this.f.validBefore),
      ticketValidAfterMinutes: intOf(this.f.validAfter)
    };
  }

  /** The checks the server makes too, said before anything is sent. False when something must be fixed. */
  validate(): boolean {
    this.nameError = this.f.name.trim().length < 2 ? this.text.tr('APP.rsNameRequired') : null;
    this.areaError = this.f.area.trim().length < 2 ? this.text.tr('APP.rsAreaRequired') : null;
    const state = this.mapState;
    this.mapError = state === 'short' ? this.text.tr('APP.rsMapShortLink') : state === 'invalid' ? this.text.tr('APP.rsMapLinkInvalid') : null;
    if (this.pickCompany && !this.company) {
      this.text.showError(this.text.tr('APP.rsCompanyRequired'));
      return false;
    }
    return !this.nameError && !this.areaError && !this.mapError;
  }

  async save(): Promise<void> {
    if (this.busy || !this.validate()) return;
    this.busy = true;
    const body = this.body(this.place);
    const isNew = !this.saved;
    try {
      let r = this.saved ? await firstValueFrom(this.api.update(this.saved.id, body)) : await this.create(body);
      if (!r) return;
      this.saved = r;
      if (this.logoFiles.length || this.photoFiles.length || this.registerFiles.length) {
        r = await firstValueFrom(this.api.uploadFiles(r.id, { logo: this.logoFiles[0] ?? null, documents: this.registerFiles, images: this.photoFiles }));
        this.saved = r;
        this.logoFiles = [];
        this.photoFiles = [];
        this.registerFiles = [];
        this.logoUrl = r.logoUrl ?? null;
      }
      this.text.showDone(this.text.tr(isNew ? 'APP.rsCreatedMsg' : 'APP.saved'));
      this.router.navigate([restaurantsBase(this.vendor), r.id], { replaceUrl: true });
    } catch (e) {
      // the restaurant may be saved though its files failed: the next save updates it and sends the files again
      this.text.showError(e);
    } finally {
      this.busy = false;
    }
  }

  /**
   * POST; an admin whose company is not a restaurant partner yet (422 NOT_A_RESTAURANT_PARTNER) is offered to switch
   * the company's restaurants on and add it.
   */
  private async create(body: RestaurantRequest): Promise<StaffRestaurant | null> {
    try {
      return await firstValueFrom(this.api.create(body));
    } catch (e) {
      if (this.vendor || !(e instanceof ApiError) || e.code !== 'NOT_A_RESTAURANT_PARTNER' || !body.companyId || !this.session.can(P.companyCreate)) throw e;
      const ok = await this.dialogs.confirm({
        title: this.text.tr('APP.rsEnableCompany'),
        message: this.text.tr('APP.rsEnableCompanyQ', { name: this.company?.name ?? '' }),
        confirm: this.text.tr('APP.rsEnableCompany')
      });
      if (!ok) return null;
      await firstValueFrom(this.api.enableRestaurants(body.companyId));
      return await firstValueFrom(this.api.create(body));
    }
  }
}
