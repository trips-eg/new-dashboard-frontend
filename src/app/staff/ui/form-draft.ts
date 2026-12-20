import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { TsFormatPipe } from './kit';

/**
 * A form kept on this browser while it is filled in (20 Dec 2026, the owner: «عايزة المنيو يتحفظ كمسودة زي الخروجات
 * والرحلات والحج والعمرة»), as Trips Partners' FormDraftStore: one draft per form, restaurant and user, with the time
 * it was saved. Files (photos, the menu's PDF) aren't kept.
 */
export interface StoredDraft<T> {
  data: T;
  at: Date;
}

/** The signed-in user's id from what the sign-in stored (0 when it can't be read). */
export function draftUserId(): number {
  try {
    const raw = sessionStorage.getItem('user') ?? localStorage.getItem('user');
    const id = raw ? JSON.parse(raw)?.id : null;
    return typeof id === 'number' && id > 0 ? id : 0;
  } catch {
    return 0;
  }
}

/** "menu_draft.<restaurantId>.<userId>". */
export function draftKey(kind: string, restaurantId: number, userId: number | null | undefined = draftUserId()): string {
  return `${kind}.${restaurantId}.${userId || 0}`;
}

export const FormDraftStore = {
  load<T>(key: string): StoredDraft<T> | null {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return null;
      const j = JSON.parse(raw);
      const at = new Date(j?.at);
      if (j?.data == null || isNaN(at.getTime())) return null;
      return { data: j.data as T, at };
    } catch {
      return null;
    }
  },

  save<T>(key: string, data: T, at = new Date()): void {
    try {
      localStorage.setItem(key, JSON.stringify({ at: at.toISOString(), data }));
    } catch {
      // the browser's storage is full or off: the form still works, only the draft isn't kept
    }
  },

  clear(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      // nothing to do
    }
  }
};

/**
 * Saves a form's draft every few seconds while it changes. [read] gives the draft, or null when there is nothing
 * worth keeping (then the stored one is left as it is).
 */
export class DraftAutosave<T> {
  private timer: ReturnType<typeof setInterval> | null = null;
  private last = '';
  private stopped = false;

  constructor(
    private readonly key: string,
    private readonly read: () => T | null,
    private readonly everyMs = 4000
  ) {}

  start(): void {
    if (this.timer == null && !this.stopped) this.timer = setInterval(() => this.flush(), this.everyMs);
  }

  /** Saves now if the draft changed since the last save; true when it saved. */
  flush(): boolean {
    if (this.stopped) return false;
    const data = this.read();
    if (data == null) return false;
    const encoded = JSON.stringify(data);
    if (encoded === this.last) return false;
    this.last = encoded;
    FormDraftStore.save(this.key, data);
    return true;
  }

  /** What was stored is the one to compare with (a restored draft isn't saved again unchanged). */
  seen(data: T): void {
    this.last = JSON.stringify(data);
  }

  /** The form is on the server now, or its draft was thrown away: nothing more is kept. */
  finish(): void {
    this.stopped = true;
    this.stop();
    FormDraftStore.clear(this.key);
  }

  /** «ابدأ من جديد»: the stored draft goes, and saving starts again from the next change. */
  reset(): void {
    this.last = '';
    FormDraftStore.clear(this.key);
  }

  /** Leaving the form: saves what changed, then stops. */
  dispose(): void {
    this.flush();
    this.stop();
  }

  private stop(): void {
    if (this.timer != null) clearInterval(this.timer);
    this.timer = null;
  }
}

/** «عندك مسودة من الجمعة 5 أبريل 7:00 م · كمّل · ابدأ من جديد», in one line (Partners' DraftBanner). */
@Component({
  selector: 'ts-draft-banner',
  standalone: true,
  imports: [CommonModule, TranslateModule, TsFormatPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="ts-draft-banner" role="status" data-draft-banner>
      <i class="ti ti-restore" aria-hidden="true"></i>
      <span class="ts-draft-banner__text">{{ 'APP.draftFound' | translate: { when: (at | ts: 'day') + ' ' + (at | ts: 'time') } }}</span>
      <span class="ts-draft-banner__links">
        <button type="button" class="btn btn-link btn-sm is-quiet" (click)="discard.emit()" data-draft-discard>{{ 'APP.draftStartOver' | translate }}</button>
        <button type="button" class="btn btn-link btn-sm" (click)="restore.emit()" data-draft-restore>{{ 'APP.draftContinue' | translate }}</button>
      </span>
    </div>
  `,
  styles: [
    `
      .ts-draft-banner { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 4px; padding-inline-start: 12px; margin-bottom: 12px; border-radius: 14px; background: var(--ts-info-bg, #eaf2ff); color: var(--ts-info-fg, #1d4ed8); font-size: 13px; }
      .ts-draft-banner > i { font-size: 18px; }
      .ts-draft-banner__text { flex: 1 1 200px; min-width: 0; }
      .ts-draft-banner__links { display: inline-flex; gap: 2px; margin-inline-start: auto; }
      .ts-draft-banner .btn { font-weight: 700; text-decoration: none; padding: 6px 8px; }
      .ts-draft-banner .btn.is-quiet { color: var(--ts-ink-muted, #6b7280); }
    `
  ]
})
export class DraftBannerComponent {
  @Input({ required: true }) at!: Date;
  @Output() restore = new EventEmitter<void>();
  @Output() discard = new EventEmitter<void>();
}
