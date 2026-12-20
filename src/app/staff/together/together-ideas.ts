import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { KIT } from '../ui/kit';
import { SwitchRowComponent } from '../ui/controls';
import { FieldComponent } from '../forms/form-kit';
import { TogetherSettings } from './together-api';

/**
 * «أفكار زيادة للجروبات» (6 Dec 2026): twelve more ideas for Trips Together, each the admin's own switch (off until
 * turned on; the app shows an idea only while it is on). Every pound comes out of Trips' commission and, on one
 * booking, the group discount + extras + credits + organizer gift never pass half of it (the server enforces it).
 * The form keeps numbers as typed; ideasBody() turns them back into the settings fields and checks the ranges.
 */

/** The ideas part of the settings form: switches, day chips and numbers as typed. */
export interface IdeasForm {
  showGroupSavingOn: boolean;
  walletSplitOn: boolean;
  walletSplitPercent: string;
  earlyPayOn: boolean;
  earlyPayHours: string;
  earlyPayPercent: string;
  lastSeatsOn: boolean;
  lastSeatsDays: string;
  lastSeatsPercent: string;
  weekdayOn: boolean;
  weekdayDays: number[];
  weekdayPercent: string;
  firstGroupOn: boolean;
  repeatOn: boolean;
  repeatDays: string;
  repeatPercent: string;
  inviteNewOn: boolean;
  inviteNewPercent: string;
  inviteNewMax: string;
  challengeOn: boolean;
  challengePrize: string;
  challengeMinPeople: string;
  companyOn: boolean;
  companyMinPeople: string;
  assistantOffersOn: boolean;
  oneMoreOn: boolean;
}

type OnKey = { [K in keyof IdeasForm]: IdeasForm[K] extends boolean ? K : never }[keyof IdeasForm];
type NumKey = { [K in keyof IdeasForm]: IdeasForm[K] extends string ? K : never }[keyof IdeasForm];

/** One number of an idea: its label, unit (suffix) and the range the server accepts. */
export interface IdeaField {
  key: NumKey;
  label: string;
  suffix: 'pctCommission' | 'pctDiscount' | 'egp' | 'hours' | 'days' | 'people';
  min: number;
  max: number;
  int?: boolean;
}

/** One idea: its switch, the i18n key of its title and explanation (TOGETHER.idea_<name> / idea_<name>Text), its numbers. */
export interface IdeaDef {
  name: string;
  on: OnKey;
  icon: string;
  fields: IdeaField[];
  /** The weekday chips (weekdayDays). */
  days?: boolean;
}

/** The twelve ideas, in the contract's order. */
export const IDEAS: readonly IdeaDef[] = [
  { name: 'showGroupSaving', on: 'showGroupSavingOn', icon: 'ti ti-users', fields: [] },
  {
    name: 'walletSplit', on: 'walletSplitOn', icon: 'ti ti-wallet',
    fields: [{ key: 'walletSplitPercent', label: 'ideaWalletSplitPercent', suffix: 'pctDiscount', min: 10, max: 90 }]
  },
  {
    name: 'earlyPay', on: 'earlyPayOn', icon: 'ti ti-bolt',
    fields: [
      { key: 'earlyPayHours', label: 'ideaWithinHours', suffix: 'hours', min: 1, max: 336, int: true },
      { key: 'earlyPayPercent', label: 'ideaExtraPercent', suffix: 'pctCommission', min: 0, max: 50 }
    ]
  },
  {
    name: 'lastSeats', on: 'lastSeatsOn', icon: 'ti ti-armchair',
    fields: [
      { key: 'lastSeatsDays', label: 'ideaDaysBefore', suffix: 'days', min: 1, max: 60, int: true },
      { key: 'lastSeatsPercent', label: 'ideaExtraPercent', suffix: 'pctCommission', min: 0, max: 50 }
    ]
  },
  {
    name: 'weekday', on: 'weekdayOn', icon: 'ti ti-calendar-week', days: true,
    fields: [{ key: 'weekdayPercent', label: 'ideaExtraPercent', suffix: 'pctCommission', min: 0, max: 50 }]
  },
  { name: 'firstGroup', on: 'firstGroupOn', icon: 'ti ti-stairs-up', fields: [] },
  {
    name: 'repeat', on: 'repeatOn', icon: 'ti ti-repeat',
    fields: [
      { key: 'repeatDays', label: 'ideaRepeatDays', suffix: 'days', min: 1, max: 365, int: true },
      { key: 'repeatPercent', label: 'ideaCreditPercent', suffix: 'pctCommission', min: 0, max: 50 }
    ]
  },
  {
    name: 'inviteNew', on: 'inviteNewOn', icon: 'ti ti-user-plus',
    fields: [
      { key: 'inviteNewPercent', label: 'ideaPercentOfCommission', suffix: 'pctCommission', min: 0, max: 50 },
      { key: 'inviteNewMax', label: 'ideaMaxEgp', suffix: 'egp', min: 0, max: 10000 }
    ]
  },
  {
    name: 'challenge', on: 'challengeOn', icon: 'ti ti-trophy',
    fields: [
      { key: 'challengePrize', label: 'ideaPrize', suffix: 'egp', min: 0, max: 100000 },
      { key: 'challengeMinPeople', label: 'ideaMinPeople', suffix: 'people', min: 2, max: 500, int: true }
    ]
  },
  {
    name: 'company', on: 'companyOn', icon: 'ti ti-building',
    fields: [{ key: 'companyMinPeople', label: 'ideaCompanyMin', suffix: 'people', min: 2, max: 1000, int: true }]
  },
  { name: 'assistantOffers', on: 'assistantOffersOn', icon: 'ti ti-robot', fields: [] },
  { name: 'oneMore', on: 'oneMoreOn', icon: 'ti ti-user-question', fields: [] }
];

/** The weekday chips: 0 = Sunday … 6 = Saturday (TOGETHER.day_<n>). */
export const WEEK_DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** The ideas form from the saved settings, with the contract's defaults for anything missing. */
export function ideasForm(s: Partial<TogetherSettings>): IdeasForm {
  const str = (v: number | null | undefined, d: number): string => String(v ?? d);
  return {
    showGroupSavingOn: !!s.showGroupSavingOn,
    walletSplitOn: !!s.walletSplitOn,
    walletSplitPercent: str(s.walletSplitPercent, 50),
    earlyPayOn: !!s.earlyPayOn,
    earlyPayHours: str(s.earlyPayHours, 24),
    earlyPayPercent: str(s.earlyPayPercent, 10),
    lastSeatsOn: !!s.lastSeatsOn,
    lastSeatsDays: str(s.lastSeatsDays, 7),
    lastSeatsPercent: str(s.lastSeatsPercent, 15),
    weekdayOn: !!s.weekdayOn,
    weekdayDays: Array.isArray(s.weekdayDays) ? [...new Set(s.weekdayDays.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b) : [0, 1, 2, 3],
    weekdayPercent: str(s.weekdayPercent, 10),
    firstGroupOn: !!s.firstGroupOn,
    repeatOn: !!s.repeatOn,
    repeatDays: str(s.repeatDays, 60),
    repeatPercent: str(s.repeatPercent, 10),
    inviteNewOn: !!s.inviteNewOn,
    inviteNewPercent: str(s.inviteNewPercent, 10),
    inviteNewMax: str(s.inviteNewMax, 100),
    challengeOn: !!s.challengeOn,
    challengePrize: str(s.challengePrize, 500),
    challengeMinPeople: str(s.challengeMinPeople, 6),
    companyOn: !!s.companyOn,
    companyMinPeople: str(s.companyMinPeople, 15),
    assistantOffersOn: !!s.assistantOffersOn,
    oneMoreOn: !!s.oneMoreOn
  };
}

/** A typed number with Arabic digits and the Arabic decimal comma allowed; NaN when it isn't one. */
export function ideaNumber(v: string, int = false): number {
  const n = Number(String(v ?? '').trim().replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace('٫', '.'));
  if (String(v ?? '').trim() === '' || !Number.isFinite(n)) return NaN;
  return int ? Math.round(n) : n;
}

/** What the form is missing: the idea and field out of range (for the message), or the weekday with no day. */
export type IdeasProblem = { idea: string; field: string; min: number; max: number } | { idea: 'weekday'; noDays: true };

/**
 * The settings fields of the ideas, or the first problem. Every range is checked even for an idea that is off,
 * as the server checks them all.
 */
export function ideasBody(f: IdeasForm): { body: Partial<TogetherSettings>; problem: IdeasProblem | null } {
  const nums: Partial<Record<NumKey, number>> = {};
  let problem: IdeasProblem | null = null;
  for (const idea of IDEAS) {
    for (const fd of idea.fields) {
      const n = ideaNumber(f[fd.key], fd.int);
      nums[fd.key] = n;
      if (!problem && (isNaN(n) || n < fd.min || n > fd.max)) problem = { idea: idea.name, field: fd.label, min: fd.min, max: fd.max };
    }
  }
  const days = [...new Set(f.weekdayDays.filter((d) => d >= 0 && d <= 6))].sort((a, b) => a - b);
  if (!problem && f.weekdayOn && !days.length) problem = { idea: 'weekday', noDays: true };
  const body: Partial<TogetherSettings> = {
    showGroupSavingOn: f.showGroupSavingOn,
    walletSplitOn: f.walletSplitOn,
    walletSplitPercent: nums.walletSplitPercent,
    earlyPayOn: f.earlyPayOn,
    earlyPayHours: nums.earlyPayHours,
    earlyPayPercent: nums.earlyPayPercent,
    lastSeatsOn: f.lastSeatsOn,
    lastSeatsDays: nums.lastSeatsDays,
    lastSeatsPercent: nums.lastSeatsPercent,
    weekdayOn: f.weekdayOn,
    weekdayDays: days,
    weekdayPercent: nums.weekdayPercent,
    firstGroupOn: f.firstGroupOn,
    repeatOn: f.repeatOn,
    repeatDays: nums.repeatDays,
    repeatPercent: nums.repeatPercent,
    inviteNewOn: f.inviteNewOn,
    inviteNewPercent: nums.inviteNewPercent,
    inviteNewMax: nums.inviteNewMax,
    challengeOn: f.challengeOn,
    challengePrize: nums.challengePrize,
    challengeMinPeople: nums.challengeMinPeople,
    companyOn: f.companyOn,
    companyMinPeople: nums.companyMinPeople,
    assistantOffersOn: f.assistantOffersOn,
    oneMoreOn: f.oneMoreOn
  };
  return { body, problem };
}

/** The «أفكار زيادة للجروبات» card of the Together settings: the general note, then one block per idea. */
@Component({
  selector: 'ts-together-ideas',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT, SwitchRowComponent, FieldComponent],
  changeDetection: ChangeDetectionStrategy.Default,
  template: `
    <ts-card [title]="'TOGETHER.ideasTitle' | translate" [subtitle]="'TOGETHER.ideasSubtitle' | translate" icon="ti ti-bulb">
      <p class="tg-ideas-note"><i class="ti ti-info-circle" aria-hidden="true"></i><span>{{ 'TOGETHER.ideasNote' | translate }}</span></p>
      <section *ngFor="let idea of ideas; let i = index" class="tg-idea" [class.is-on]="f[idea.on]" [attr.data-idea]="idea.name">
        <div class="tg-idea__head">
          <span class="tg-idea__n">{{ i + 1 }}</span>
          <i [class]="idea.icon + ' tg-idea__icon'" aria-hidden="true"></i>
          <ts-switch-row
            class="tg-idea__switch"
            [title]="'TOGETHER.idea_' + idea.name | translate"
            [subtitle]="'TOGETHER.idea_' + idea.name + 'Text' | translate"
            [value]="!!f[idea.on]"
            [disabled]="!canEdit"
            (valueChange)="set(idea.on, $event)"
          ></ts-switch-row>
        </div>
        <div class="tg-idea__body" *ngIf="f[idea.on] && (idea.fields.length || idea.days)">
          <div *ngIf="idea.days" class="tg-days" role="group" [attr.aria-label]="'TOGETHER.ideaDays' | translate">
            <span class="tg-days__label">{{ 'TOGETHER.ideaDays' | translate }}</span>
            <div class="ts-chips ts-chips--wrap">
              <button
                *ngFor="let d of weekDays"
                type="button"
                class="ts-chip"
                [class.is-selected]="f.weekdayDays.includes(d)"
                [attr.aria-pressed]="f.weekdayDays.includes(d)"
                [disabled]="!canEdit"
                (click)="toggleDay(d)"
              >{{ 'TOGETHER.day_' + d | translate }}</button>
            </div>
            <small *ngIf="!f.weekdayDays.length" class="tg-days__warn">{{ 'TOGETHER.ideaNoDays' | translate }}</small>
          </div>
          <div class="tg-idea__fields" *ngIf="idea.fields.length">
            <ts-field
              *ngFor="let fd of idea.fields"
              [name]="fd.key"
              [label]="'TOGETHER.' + fd.label | translate"
              [suffix]="'TOGETHER.unit_' + fd.suffix | translate"
              [hint]="fd.min + ' – ' + fd.max"
              [number]="true"
              [readonly]="!canEdit"
              [value]="f[fd.key]"
              (valueChange)="setNum(fd.key, $event)"
            ></ts-field>
          </div>
        </div>
      </section>
    </ts-card>
  `,
  styles: [
    `
      .tg-ideas-note { display: flex; gap: 10px; align-items: flex-start; margin: 0 0 12px; padding: 12px 14px; border-radius: 12px; background: var(--ts-pend-bg); color: var(--ts-pend-ink); border: 1px solid var(--ts-pend-line); font-size: 13px; line-height: 1.7; }
      .tg-ideas-note i { font-size: 18px; margin-top: 2px; }
      .tg-idea { border: 1px solid var(--ts-line); border-radius: 14px; padding: 6px 12px; margin-top: 10px; background: var(--ts-surface); }
      .tg-idea.is-on { border-color: var(--ts-ok-line, var(--ts-line)); background: var(--ts-subtle); }
      .tg-idea__head { display: flex; gap: 10px; align-items: flex-start; }
      .tg-idea__n { flex: none; width: 24px; height: 24px; margin-top: 14px; border-radius: 50%; background: var(--ts-selected); color: var(--ts-ink); font-size: 12px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center; }
      .tg-idea__icon { flex: none; margin-top: 16px; font-size: 18px; color: var(--ts-navy); }
      .tg-idea__switch { flex: 1; min-width: 0; display: block; }
      .tg-idea__switch ::ng-deep small { line-height: 1.7; white-space: normal; }
      .tg-idea__body { padding: 4px 0 10px; padding-inline-start: 34px; }
      .tg-idea__fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr)); gap: 10px; }
      .tg-days { margin-bottom: 10px; }
      .tg-days__label { display: block; font-size: 12.5px; font-weight: 600; color: var(--ts-ink-muted); margin-bottom: 6px; }
      .tg-days .ts-chip { cursor: pointer; }
      .tg-days__warn { display: block; margin-top: 6px; color: var(--ts-danger-ink, #c0392b); font-size: 12.5px; }
      @media (max-width: 560px) { .tg-idea__body { padding-inline-start: 0; } .tg-idea__n { display: none; } }
    `
  ]
})
export class TogetherIdeasComponent {
  @Input({ required: true }) f!: IdeasForm;
  @Input() canEdit = false;
  readonly ideas = IDEAS;
  readonly weekDays = WEEK_DAYS;

  set(key: OnKey, on: boolean): void {
    if (this.canEdit) this.f[key] = on;
  }

  setNum(key: NumKey, v: string): void {
    if (this.canEdit) this.f[key] = v;
  }

  toggleDay(d: number): void {
    if (!this.canEdit) return;
    const days = this.f.weekdayDays.includes(d) ? this.f.weekdayDays.filter((x) => x !== d) : [...this.f.weekdayDays, d];
    this.f.weekdayDays = days.sort((a, b) => a - b);
  }
}
