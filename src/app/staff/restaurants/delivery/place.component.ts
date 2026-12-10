import { Component, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { KIT } from '../../ui/kit';
import { FieldComponent } from '../../forms/form-kit';
import { isShortMapLink, latLngInMapLink } from '../map-link';
import { Branch } from './delivery-api';
import { RD_UI, RdScreen } from './delivery-ui';
import { MapAreaFound, MapPoint, RdZonesMapComponent, findAreaOnMap } from './zones-map.component';

const CAIRO: MapPoint = { lat: 30.0444, lng: 31.2357 };

/**
 * «مكان الفرع وعنوانه» (Trips Partners' BranchPlaceScreen, 10 Dec 2026, the owner: «فيه اضافة لوكيشن الفرع؟ لو مش
 * موجودة ضيفها واكتب عنوان الفرع للعميل»): the branch's pin (a click on the map or a drag puts it on the branch; a
 * search by area or a Google Maps link takes the map near) and the address the customer reads on the restaurant page,
 * the tracking and the ticket. The delivery time counts from the pin.
 */
@Component({
  selector: 'ts-rd-branch-place',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, ...RD_UI, FieldComponent, RdZonesMapComponent],
  template: `
    <div class="ts-screen ts-screen--narrow">
      <ts-appbar [title]="'RD.branchPlace' | translate" [subtitle]="branch?.name"></ts-appbar>
      <ts-loading *ngIf="loading"></ts-loading>
      <ts-error *ngIf="loadError" [error]="loadError" (retry)="load()"></ts-error>
      <ts-empty *ngIf="!loading && !loadError && !branch" icon="ti ti-building-store" [message]="'APP.errNotAvailable' | translate"></ts-empty>

      <ng-container *ngIf="branch && !loading">
        <ts-rd-step icon="ti ti-map-pin" color="#0ea5b7" bg="var(--ts-info-bg, #e6f7fa)" [title]="'RD.placeMapTitle' | translate" [subtitle]="'RD.placeMapClickHint' | translate">
          <form class="rdp-search" (submit)="$event.preventDefault(); find()">
            <i class="ti ti-search" aria-hidden="true"></i>
            <input type="search" class="form-control" [placeholder]="'RD.placeSearch' | translate" [attr.aria-label]="'RD.placeSearch' | translate" [(ngModel)]="query" name="q" />
            <button type="submit" class="ts-icon-btn" [disabled]="searching || !query.trim()" [attr.aria-label]="'APP.search' | translate">
              <i *ngIf="searching" class="pi pi-spin pi-spinner"></i>
              <i *ngIf="!searching" class="ti ti-arrow-left"></i>
            </button>
          </form>
          <p *ngIf="searchNote" class="rdp-note">{{ searchNote }}</p>

          <ts-rd-zones-map
            #map
            class="rdp-map"
            [center]="start"
            [showBranch]="false"
            [pin]="pin"
            [picking]="true"
            [initialZoom]="hadPin ? 16 : 11"
            [height]="300"
            (pinChange)="setPin($event)"
          >
            <span *ngIf="!pin" class="rdp-over">{{ 'RD.placeMapClickHint' | translate }}</span>
          </ts-rd-zones-map>
          <p *ngIf="pin" class="rdp-note rdp-coords" dir="ltr">{{ pin.lat.toFixed(6) }}, {{ pin.lng.toFixed(6) }}</p>

          <button type="button" class="btn btn-link rdp-link-toggle" (click)="showLink = !showLink">
            <i class="ti ti-link"></i>{{ 'RD.placeLink' | translate }}
          </button>
          <ng-container *ngIf="showLink">
            <label class="ts-field">
              <span>{{ 'RD.branchMap' | translate }}</span>
              <div class="ts-input-wrap">
                <input type="url" class="form-control" dir="ltr" placeholder="maps.google.com/…" [ngModel]="link" (ngModelChange)="readLink($event)" />
              </div>
            </label>
            <p *ngIf="linkNote" class="rdp-note">{{ linkNote | translate }}</p>
          </ng-container>
        </ts-rd-step>

        <ts-rd-step icon="ti ti-building-store" color="var(--ts-accent, #e8740f)" bg="var(--ts-subtle, #fff9f0)" [title]="'RD.placeAddressTitle' | translate" [subtitle]="'RD.placeCustomerNote' | translate">
          <ts-field
            [label]="'RD.placeAddress' | translate"
            [hint]="'RD.placeAddressHint' | translate"
            [required]="true"
            [lines]="2"
            [value]="address"
            (valueChange)="address = $event; error = null"
          ></ts-field>
          <ts-field [label]="'RD.area' | translate" [required]="true" [value]="area" (valueChange)="area = $event; error = null"></ts-field>
        </ts-rd-step>

        <ts-rd-note *ngIf="error" tone="danger">{{ error | translate }}</ts-rd-note>

        <div class="ts-sticky-foot">
          <button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy" (click)="save()">
            <i *ngIf="busy" class="pi pi-spin pi-spinner"></i><i *ngIf="!busy" class="ti ti-check"></i>{{ 'APP.save' | translate }}
          </button>
        </div>
      </ng-container>
    </div>
  `,
  styles: [
    `
      .rdp-search { position: relative; display: flex; align-items: center; gap: 6px; }
      .rdp-search > i { position: absolute; inset-inline-start: 12px; color: var(--ts-ink-muted); pointer-events: none; }
      .rdp-search input { padding-inline-start: 36px; }
      .rdp-note { margin: 6px 0 0; font-size: 12px; color: var(--ts-ink-muted); }
      .rdp-coords { text-align: end; font-variant-numeric: tabular-nums; }
      .rdp-map { margin-top: 10px; }
      .rdp-over {
        padding: 6px 10px; border-radius: 99px; background: rgba(255, 255, 255, 0.94); color: var(--ts-ink); font-size: 12px;
        text-align: center; box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
      }
      .rdp-link-toggle { display: inline-flex; align-items: center; gap: 6px; padding-inline: 0; margin-top: 6px; font-weight: 700; }
    `
  ]
})
export class RdBranchPlaceComponent extends RdScreen implements OnInit {
  private readonly location = inject(Location);
  @ViewChild('map') map?: RdZonesMapComponent;

  branch: Branch | null = null;
  loading = true;
  loadError: unknown = null;
  busy = false;
  searching = false;

  /** Where the map opens: the saved pin, or Cairo. */
  start: MapPoint = CAIRO;
  pin: MapPoint | null = null;
  hadPin = false;
  address = '';
  area = '';
  query = '';
  link = '';
  showLink = false;
  searchNote: string | null = null;
  /** i18n keys. */
  linkNote: string | null = null;
  error: string | null = null;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading = true;
    this.loadError = null;
    this.subs.add(
      this.api.branches(this.rid).subscribe({
        next: (list) => {
          this.loading = false;
          const b = list.find((x) => x.id === this.branchId) ?? null;
          if (b) this.take(b);
        },
        error: (e) => {
          this.loading = false;
          this.loadError = e;
        }
      })
    );
  }

  private take(b: Branch): void {
    this.branch = b;
    this.address = b.address;
    this.area = b.area;
    if (b.latitude != null && b.longitude != null) {
      this.pin = { lat: b.latitude, lng: b.longitude };
      this.start = this.pin;
      this.hadPin = true;
    }
  }

  setPin(p: MapPoint): void {
    this.pin = { lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6) };
    this.error = null;
  }

  private goTo(p: MapPoint, zoom: number): void {
    this.setPin(p);
    this.map?.moveTo(p, zoom);
  }

  /** «دوّر على المنطقة»: the map goes to the area found by its name (OpenStreetMap, as the delivery areas). */
  async find(): Promise<void> {
    const q = this.query.trim();
    if (!q || this.searching) return;
    this.searching = true;
    this.searchNote = null;
    let found: MapAreaFound[] = [];
    try {
      found = await findAreaOnMap(q, this.text.arabic ? 'ar' : 'en', this.branch?.market ?? 'Egypt');
    } catch {
      found = [];
    }
    this.searching = false;
    const f = found[0];
    if (!f) {
      this.searchNote = this.text.tr('RD.placeSearchNone');
      return;
    }
    this.goTo(f.center, 15);
    if (!this.area.trim()) this.area = f.short;
    this.searchNote = this.text.tr('RD.placeSearchFound', { name: f.short });
  }

  /** A Google Maps link (or "lat, lng") puts the pin on its place. */
  readLink(v: string): void {
    this.link = v;
    const p = latLngInMapLink(v);
    if (p) {
      this.goTo(p, 17);
      this.linkNote = 'RD.placeLinkFound';
    } else this.linkNote = !v.trim() ? null : isShortMapLink(v) ? 'RD.placeLinkShort' : 'RD.placeLinkNone';
  }

  save(): void {
    if (this.busy) return;
    const address = this.address.trim();
    const area = this.area.trim();
    this.error = !area ? 'RD.errBranchPlace' : address.length < 4 ? 'RD.errBranchAddress' : !this.pin ? 'RD.placeNoPinClick' : null;
    if (this.error || !this.pin) return;
    this.busy = true;
    this.api.setBranchPlace(this.rid, this.branchId, { area, address, lat: this.pin.lat, lng: this.pin.lng }).subscribe({
      next: () => {
        this.busy = false;
        this.text.showDone(this.text.tr('RD.placeSaved'));
        // back where it was opened from (the branch, its delivery areas); the branch when opened by its link
        if (window.history.length > 1) this.location.back();
        else this.go('branches/' + this.branchId);
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}
