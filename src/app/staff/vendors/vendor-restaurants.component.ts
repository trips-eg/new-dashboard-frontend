import { Component, Input, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, map } from 'rxjs';
import { StaffText } from '../ui/kit';
import { StaffHttp } from '../core/staff-http';

/** PUT /api/staff/admin/restaurants/companies/{id}/partner-model {isRestaurant}: the vendor's restaurants module (Company.IsRestaurant), admins only. */
export function setVendorRestaurants(http: StaffHttp, companyId: number, on: boolean): Observable<boolean> {
  return http
    .put<{ isRestaurant?: boolean } | null>(`/api/staff/admin/restaurants/companies/${companyId}/partner-model`, { isRestaurant: on })
    .pipe(map((d) => d?.isRestaurant ?? on));
}

/**
 * «وحدة المطاعم» of an existing vendor (Trips Partners' vendor page, 11 Dec 2026): switches the restaurants module on or
 * off, so the partner can add its restaurant and menu. The server has no read of it, so both choices are offered, as in
 * Partners; a new vendor gets the «مطاعم» switch in its form instead.
 */
@Component({
  selector: 'ts-vendor-restaurants',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <div class="ts-vendor-restaurants">
      <strong><i class="ti ti-tools-kitchen-2"></i> {{ 'APP.rsModule' | translate }}</strong>
      <p class="ts-muted">{{ 'APP.rsModuleHint' | translate }}</p>
      <p *ngIf="state != null" class="ts-vendor-restaurants__state" [class.is-on]="state">{{ (state ? 'APP.rsModuleIsOn' : 'APP.rsModuleIsOff') | translate }}</p>
      <div class="ts-vendor-restaurants__row">
        <button type="button" class="btn btn-primary btn-sm" [disabled]="busy" (click)="set(true)"><i class="ti ti-circle-check"></i>{{ 'APP.rsModuleOn' | translate }}</button>
        <button type="button" class="btn btn-outline-secondary btn-sm" [disabled]="busy" (click)="set(false)"><i class="ti ti-circle-minus"></i>{{ 'APP.rsModuleOff' | translate }}</button>
      </div>
    </div>
  `,
  styles: [
    `
      .ts-vendor-restaurants { padding: 12px 14px; border: 1px solid var(--ts-line, #eee); border-radius: 14px; margin: 10px 0; }
      .ts-vendor-restaurants p { margin: 4px 0 8px; font-size: 13px; }
      .ts-vendor-restaurants__row { display: flex; gap: 8px; flex-wrap: wrap; }
      .ts-vendor-restaurants__state { font-weight: 600; color: var(--ts-danger-ink); }
      .ts-vendor-restaurants__state.is-on { color: var(--ts-ok-fg); }
    `
  ]
})
export class VendorRestaurantsComponent {
  private readonly http = inject(StaffHttp);
  private readonly text = inject(StaffText);
  @Input({ required: true }) companyId!: number;
  busy = false;
  /** What the server answered to the last switch; unknown before it. */
  state: boolean | null = null;

  set(on: boolean): void {
    if (this.busy) return;
    this.busy = true;
    setVendorRestaurants(this.http, this.companyId, on).subscribe({
      next: (saved) => {
        this.busy = false;
        this.state = saved;
        this.text.showDone(this.text.tr(saved ? 'APP.rsModuleIsOn' : 'APP.rsModuleIsOff'));
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}
