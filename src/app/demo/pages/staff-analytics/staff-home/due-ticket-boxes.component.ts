import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Overview } from '../staff-analytics.service';
import { TsNumPipe } from '../staff-ui';

/**
 * Two boxes on the due card: the money and tickets of what is due, used and not used. The admin pays for the used
 * ones only (the owner, 30 Dec 2026). Nothing shows without outing tickets, or from an older server.
 */
@Component({
  selector: 'app-due-ticket-boxes',
  standalone: true,
  imports: [CommonModule, TranslateModule, TsNumPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-kpi__boxes" *ngIf="shown">
      <div class="ts-kpi__box">
        <span class="ts-kpi__box-label">{{ 'STAFF_UI.DUE_USED' | translate }}</span>
        <strong>{{ today.dueUsedAmount | tsNum }}</strong>
        <span class="ts-kpi__box-note">{{ 'STAFF_UI.DUE_COUNT' | translate: { n: today.dueTicketsUsed ?? 0 | tsNum } }}</span>
      </div>
      <div class="ts-kpi__box is-soft">
        <span class="ts-kpi__box-label">{{ 'STAFF_UI.DUE_NOT_USED' | translate }}</span>
        <strong>{{ today.dueNotUsedAmount | tsNum }}</strong>
        <span class="ts-kpi__box-note">{{ 'STAFF_UI.DUE_COUNT' | translate: { n: today.dueTicketsNotUsed ?? 0 | tsNum } }}</span>
      </div>
    </div>
  `
})
export class DueTicketBoxesComponent {
  @Input({ required: true }) today!: Overview['today'];

  get shown(): boolean {
    const t = this.today;
    return t.dueUsedAmount != null && t.dueNotUsedAmount != null && (t.dueTicketsUsed ?? 0) + (t.dueTicketsNotUsed ?? 0) > 0;
  }
}
