import { Component, Injectable, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { Observable, firstValueFrom } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { StaffDialogs } from '../ui/dialogs';
import { StaffHttp } from '../core/staff-http';
import { P, StaffSession } from '../core/session';
import { fmtDateTime } from '../core/format';

export type AppSectionKey = 'trips' | 'outings' | 'hajj' | 'restaurants';

/** One section of the customer app (GET api/staff/admin/app-sections, 18 Dec 2026). */
export interface AppSectionState {
  key: AppSectionKey;
  name: string;
  on: boolean;
  changedAt: string | null;
  changedByName: string | null;
}

@Injectable({ providedIn: 'root' })
export class AppSectionsApi {
  private readonly http = inject(StaffHttp);
  list(): Observable<AppSectionState[]> {
    return this.http.get<AppSectionState[]>('/api/staff/admin/app-sections');
  }
  set(key: AppSectionKey, on: boolean): Observable<unknown> {
    return this.http.put<unknown>('/api/staff/admin/app-sections', { key, on });
  }
}

export const SECTION_ICONS: Record<AppSectionKey, string> = {
  trips: 'ti ti-mountain',
  outings: 'ti ti-ticket',
  hajj: 'ti ti-building-mosque',
  restaurants: 'ti ti-tools-kitchen-2'
};

/**
 * a-more-app-sections «أقسام الأبلكيشن» (18 Dec 2026): the admin turns الرحلات / الخروجات / الحج والعمرة / المطاعم off
 * or on, one at a time. Off: gone from the customer app and the website (home, search, lists, links) and no new
 * booking or order; bookings already made stay. On: all back. Turning one off asks first. AppVersion.Edit switches.
 */
@Component({
  selector: 'ts-app-sections',
  standalone: true,
  imports: [CommonModule, TranslateModule, ...KIT],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'SECTIONS.title' | translate"></ts-appbar>
      <ts-loading *ngIf="!sections && !error"></ts-loading>
      <ts-error *ngIf="error && !sections" [error]="error" (retry)="load()"></ts-error>
      <ts-card *ngIf="sections" [title]="'SECTIONS.title' | translate" [subtitle]="'SECTIONS.hint' | translate" icon="ti ti-toggle-right">
        <div class="ts-app-section" *ngFor="let s of sections; trackBy: byKey" [attr.data-key]="s.key">
          <span class="ts-app-section__icon" [class.is-off]="!s.on" aria-hidden="true"><i [class]="icon(s.key)"></i></span>
          <span class="ts-app-section__text">
            <strong>{{ s.name }}</strong>
            <small [class.is-off]="!s.on">{{ (s.on ? 'SECTIONS.shown' : 'SECTIONS.hidden') | translate }}</small>
            <small *ngIf="s.changedAt" class="ts-app-section__when">{{ 'SECTIONS.changed' | translate: { date: when(s.changedAt), by: s.changedByName || '—' } }}</small>
          </span>
          <label class="ts-switch-line ts-switch-line--bare">
            <input
              type="checkbox"
              role="switch"
              [attr.aria-label]="s.name"
              [checked]="s.on"
              [disabled]="!canEdit || busy !== null"
              (change)="toggle(s, $any($event.target))"
            />
          </label>
        </div>
        <p class="ts-app-section__note" *ngIf="!canEdit">{{ 'SECTIONS.editOnly' | translate }}</p>
      </ts-card>
    </div>
  `,
  styles: [
    `
      .ts-app-section { display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid var(--ts-line, #e6e9f0); }
      .ts-app-section:first-of-type { border-top: 0; }
      .ts-app-section__icon { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-size: 20px; background: var(--ts-selected); color: var(--ts-navy); }
      .ts-app-section__icon.is-off { background: var(--ts-danger-bg, #fdecec); color: var(--ts-ink-faint, #9aa1ad); }
      .ts-app-section__text { flex: 1; display: flex; flex-direction: column; gap: 2px; }
      .ts-app-section__text small { color: var(--ts-ok-fg, #157a47); }
      .ts-app-section__text small.is-off { color: var(--ts-danger, #c62828); }
      .ts-app-section__text small.ts-app-section__when { color: var(--ts-ink-soft, #6b7280); }
      .ts-app-section__note { margin: 8px 0 0; color: var(--ts-ink-soft, #6b7280); font-size: 13px; }
    `
  ]
})
export class AppSectionsComponent implements OnInit {
  private readonly api = inject(AppSectionsApi);
  private readonly text = inject(StaffText);
  private readonly dialogs = inject(StaffDialogs);
  private readonly session = inject(StaffSession);

  sections: AppSectionState[] | null = null;
  error: unknown = null;
  /** The section being saved. */
  busy: AppSectionKey | null = null;

  get canEdit(): boolean {
    return this.session.can(P.appVersionEdit);
  }

  ngOnInit(): void {
    this.load();
  }

  async load(): Promise<void> {
    this.error = null;
    try {
      this.sections = await firstValueFrom(this.api.list());
    } catch (e) {
      this.error = e;
    }
  }

  byKey = (_: number, s: AppSectionState) => s.key;
  icon = (key: AppSectionKey) => SECTION_ICONS[key] ?? 'ti ti-apps';
  when = (d: string) => fmtDateTime(d, this.text.arabic);

  async toggle(s: AppSectionState, input: HTMLInputElement): Promise<void> {
    const on = input.checked;
    const t = (k: string, p?: Record<string, unknown>) => this.text.tr(k, p);
    if (!on) {
      const ok = await this.dialogs.confirm({
        title: t('SECTIONS.offQ', { name: s.name }),
        message: t('SECTIONS.offMsg', { name: s.name }),
        confirm: t('SECTIONS.offYes'),
        danger: true
      });
      if (!ok) {
        input.checked = true;
        return;
      }
    }
    this.busy = s.key;
    try {
      await firstValueFrom(this.api.set(s.key, on));
      this.text.showDone(t(on ? 'SECTIONS.backOn' : 'SECTIONS.turnedOff', { name: s.name }));
      await this.load();
    } catch (e) {
      input.checked = s.on;
      this.text.showError(e);
    } finally {
      this.busy = null;
    }
  }
}
