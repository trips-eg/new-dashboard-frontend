import { CommonModule } from '@angular/common';
import { Component, Input, inject } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';
import { P, StaffSession } from '../core/session';
import { StaffText } from '../ui/kit';
import { ProductsApi } from './products-api';

/**
 * «اعرضه أول القايمة» (1 Jan 2027, the owner): raises a trip (1), outing (2) or Umrah package (4) to the top of the app's
 * list however old it is, and puts it back. The round button of the products' tables; admins with the edit permission.
 */
@Component({
  selector: 'ts-show-first-button',
  standalone: true,
  imports: [CommonModule, TranslateModule],
  template: `
    <button
      *ngIf="allowed"
      type="button"
      class="show-first"
      [class.is-on]="item?.shownFirstAt"
      [disabled]="busy"
      [title]="(item?.shownFirstAt ? 'APP.putBack' : 'APP.showFirst') | translate"
      [attr.aria-label]="(item?.shownFirstAt ? 'APP.putBack' : 'APP.showFirst') | translate"
      [attr.aria-pressed]="!!item?.shownFirstAt"
      (click)="toggle($event)"
    >
      <i class="pi pi-arrow-up"></i>
    </button>
  `,
  styles: [
    `
      .show-first {
        width: 2.75rem;
        height: 2.75rem;
        flex: none;
        border: 1px solid #c2410c;
        border-radius: 50%;
        background: transparent;
        color: #c2410c;
        cursor: pointer;
      }
      .show-first.is-on {
        background: #c2410c;
        color: #fff;
      }
      .show-first:disabled {
        opacity: 0.5;
      }
    `
  ]
})
export class ShowFirstButtonComponent {
  private readonly api = inject(ProductsApi);
  private readonly session = inject(StaffSession);
  private readonly text = inject(StaffText);
  /** StaffItemType: 1 trip, 2 outing, 4 Hajj and Umrah. */
  @Input({ required: true }) type!: number;
  /** The table's row: its shownFirstAt is changed in place. */
  @Input({ required: true }) item!: { id: number; shownFirstAt?: string | null };
  busy = false;

  get allowed(): boolean {
    return !this.session.isVendor && this.session.can(this.type === 1 ? P.travelEdit : this.type === 2 ? P.outingsEdit : P.hajjEdit);
  }

  toggle(event: Event): void {
    event.stopPropagation();
    if (this.busy) return;
    this.busy = true;
    const on = !this.item.shownFirstAt;
    this.api.setShownFirst(this.type, this.item.id, on).subscribe({
      next: (r) => {
        this.busy = false;
        this.item.shownFirstAt = r?.shownFirstAt ?? null;
        this.text.showDone(this.text.tr(on ? 'APP.shownFirstDone' : 'APP.putBackDone'));
      },
      error: (e) => {
        this.busy = false;
        this.text.showError(e);
      }
    });
  }
}
