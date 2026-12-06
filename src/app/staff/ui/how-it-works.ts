import { Component, Input, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { TsFormatPipe } from './kit';

/** One step of a «إزاي بتشتغل؟» guide: a Tabler icon class and an APP.* text key. */
export interface HowStep {
  icon: string;
  text: string;
}

/**
 * «إزاي بتشتغل؟» (6 Dec 2026): a short numbered guide at the top of a screen, one icon and one line per step.
 * Open the first time; «اخفي» folds it and the choice is kept per screen (localStorage howItWorks.<key>).
 */
@Component({
  selector: 'ts-how-it-works',
  standalone: true,
  imports: [CommonModule, TranslateModule, TsFormatPipe],
  template: `
    <section class="ts-how" [class.is-open]="open">
      <button type="button" class="ts-how__head" (click)="toggle()" [attr.aria-expanded]="open">
        <span class="ts-how__bulb"><i class="ti ti-bulb"></i></span>
        <strong class="ts-how__title">{{ title || ('APP.howItWorks' | translate) }}</strong>
        <span class="ts-how__toggle">{{ (open ? 'APP.howHide' : 'APP.howShow') | translate }}</span>
        <i class="ti" [class.ti-chevron-up]="open" [class.ti-chevron-down]="!open"></i>
      </button>
      <ol class="ts-how__steps" *ngIf="open">
        <li *ngFor="let s of steps; let i = index">
          <span class="ts-how__num">{{ i + 1 | ts }}</span>
          <i [class]="s.icon + ' ts-how__icon'"></i>
          <span class="ts-how__text">{{ s.text | translate }}</span>
        </li>
      </ol>
    </section>
  `,
  styles: [
    `
      .ts-how { background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: var(--ts-radius-card, 16px); margin-bottom: 12px; overflow: hidden; }
      .ts-how__head { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 14px; background: none; border: 0; color: var(--ts-ink); text-align: start; cursor: pointer; }
      .ts-how__head:hover { background: var(--ts-hover); }
      .ts-how__bulb { display: inline-flex; align-items: center; justify-content: center; width: 30px; height: 30px; border-radius: 50%; background: var(--ts-pend-bg); color: var(--ts-pend-ink); font-size: 18px; flex: none; }
      .ts-how__title { flex: 1; font-size: 15px; }
      .ts-how__toggle { color: var(--ts-ink-muted); font-size: 13px; }
      .ts-how__steps { list-style: none; margin: 0; padding: 4px 14px 12px; display: grid; gap: 8px; }
      .ts-how__steps li { display: flex; align-items: flex-start; gap: 10px; line-height: 1.6; }
      .ts-how__num { display: inline-flex; align-items: center; justify-content: center; width: 22px; height: 22px; border-radius: 50%; background: var(--ts-navy-soft); color: var(--ts-navy); font-size: 12px; font-weight: 700; flex: none; margin-top: 2px; }
      .ts-how__icon { font-size: 20px; color: var(--ts-teal); flex: none; margin-top: 1px; }
      .ts-how__text { flex: 1; color: var(--ts-ink-soft, var(--ts-ink)); font-size: 14px; }
    `
  ]
})
export class HowItWorksComponent implements OnInit {
  /** The screen's name for the remembered «اخفي» (e.g. "cinemas", "restaurant"). */
  @Input({ required: true }) key!: string;
  @Input({ required: true }) steps: HowStep[] = [];
  /** Already translated; «إزاي بتشتغل؟» when empty. */
  @Input() title = '';
  open = true;

  private get storageKey(): string {
    return `howItWorks.${this.key}`;
  }

  ngOnInit(): void {
    try {
      this.open = localStorage.getItem(this.storageKey) !== 'hidden';
    } catch {
      this.open = true;
    }
  }

  toggle(): void {
    this.open = !this.open;
    try {
      if (this.open) localStorage.removeItem(this.storageKey);
      else localStorage.setItem(this.storageKey, 'hidden');
    } catch {
      // Storage may be unavailable (private mode): it just opens again next time
    }
  }
}

// ---- the guides of each screen (APP.how* keys in ar.json / en.json) ----

/** «السينمات» list. */
export const HOW_CINEMAS: HowStep[] = [
  { icon: 'ti ti-movie', text: 'APP.howCinemas1' },
  { icon: 'ti ti-ticket', text: 'APP.howCinemas2' },
  { icon: 'ti ti-clock', text: 'APP.howCinemas3' },
  { icon: 'ti ti-coin', text: 'APP.howCinemas4' },
  { icon: 'ti ti-device-mobile', text: 'APP.howCinemas5' },
  { icon: 'ti ti-scan', text: 'APP.howCinemas6' }
];

/** The cinema add / edit form. */
export const HOW_CINEMA_FORM: HowStep[] = [
  { icon: 'ti ti-info-circle', text: 'APP.howCinemaForm1' },
  { icon: 'ti ti-photo', text: 'APP.howCinemaForm2' },
  { icon: 'ti ti-ticket', text: 'APP.howCinemaForm3' },
  { icon: 'ti ti-calendar-repeat', text: 'APP.howCinemaForm4' },
  { icon: 'ti ti-circle-check', text: 'APP.howCinemaForm5' }
];

/** One cinema's page. */
export const HOW_CINEMA: HowStep[] = [
  { icon: 'ti ti-edit', text: 'APP.howCinema1' },
  { icon: 'ti ti-percentage', text: 'APP.howCinema2' },
  { icon: 'ti ti-eye', text: 'APP.howCinema3' },
  { icon: 'ti ti-scan', text: 'APP.howCinema4' }
];

/** «المطاعم» list. */
export const HOW_RESTAURANTS: HowStep[] = [
  { icon: 'ti ti-building-store', text: 'APP.howRestaurants1' },
  { icon: 'ti ti-eye', text: 'APP.howRestaurants2' },
  { icon: 'ti ti-device-mobile', text: 'APP.howRestaurants3' },
  { icon: 'ti ti-receipt', text: 'APP.howRestaurants4' },
  { icon: 'ti ti-settings', text: 'APP.howRestaurants5' }
];

/** One restaurant's page. */
export const HOW_RESTAURANT: HowStep[] = [
  { icon: 'ti ti-info-circle', text: 'APP.howRestaurant1' },
  { icon: 'ti ti-tools-kitchen-2', text: 'APP.howRestaurant2' },
  { icon: 'ti ti-motorbike', text: 'APP.howRestaurant3' },
  { icon: 'ti ti-star', text: 'APP.howRestaurant4' },
  { icon: 'ti ti-eye-off', text: 'APP.howRestaurant5' }
];
