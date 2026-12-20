import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { fmtNum } from '../core/format';

/**
 * A customer's rating as five small stars (20 Dec 2026: admins and vendors didn't see the restaurant ratings). [value]
 * is 1–5; [showValue] adds the number after the stars.
 */
@Component({
  selector: 'ts-stars',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span class="ts-stars" [attr.aria-label]="label" [title]="label">
      <i *ngFor="let s of five" class="ti" [class.ti-star-filled]="s <= rounded" [class.ti-star]="s > rounded" aria-hidden="true"></i>
      <span *ngIf="showValue" class="ts-stars__n">{{ text }}</span>
    </span>
  `,
  styles: [
    `
      .ts-stars { display: inline-flex; align-items: center; gap: 1px; color: var(--ts-gold, #e0a100); font-size: 14px; line-height: 1; vertical-align: middle; }
      .ts-stars__n { margin-inline-start: 6px; color: var(--ts-ink); font-size: 13px; font-weight: 600; font-family: var(--ts-font-latin, inherit); }
    `
  ]
})
export class StarsComponent {
  @Input() value: number | null | undefined = 0;
  @Input() showValue = false;
  readonly five = [1, 2, 3, 4, 5];

  get rounded(): number {
    return Math.round(this.value ?? 0);
  }

  get text(): string {
    return fmtNum(this.value ?? 0);
  }

  get label(): string {
    return `${this.text}/5`;
  }
}

/** «⭐ 4.3 (12 تقييم)» of a restaurant; empty when nobody rated it yet. */
export function ratingSummary(rating: number | null | undefined, count: number | null | undefined, tr: (key: string, p?: Record<string, unknown>) => string): string {
  if (!count || count <= 0) return '';
  return `⭐ ${fmtNum(Math.round((rating ?? 0) * 10) / 10)} (${tr('APP.ratingsN', { n: fmtNum(count) })})`;
}
