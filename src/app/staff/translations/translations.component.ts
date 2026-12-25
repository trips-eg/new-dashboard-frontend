import { Component, OnDestroy, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslateModule } from '@ngx-translate/core';
import { Subscription } from 'rxjs';
import { KIT, StaffText } from '../ui/kit';
import { SheetComponent } from '../ui/dialogs';
import { P, StaffSession } from '../core/session';
import { ApiPage } from '../core/query';
import { fmtDateTime, fmtNum } from '../core/format';
import { TranslationRow, TranslationShow, TranslationsApi, hasArabic, lostSlots } from './translations-api';

/** a/more/translations: «ترجمة الأبلكيشن». The team reads the English the customers see and corrects it. */
@Component({
  selector: 'ts-translations',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslateModule, ...KIT, SheetComponent],
  template: `
    <div class="ts-screen">
      <ts-appbar [title]="'TRN.title' | translate" [subtitle]="'TRN.subtitle' | translate"></ts-appbar>

      <label class="ts-field tr-search"><span>{{ 'TRN.search' | translate }}</span>
        <input class="form-control" type="search" [placeholder]="'TRN.searchHint' | translate" [(ngModel)]="q" (ngModelChange)="typed()" data-q /></label>
      <div class="tr-chips" role="group" [attr.aria-label]="'TRN.show' | translate">
        <button *ngFor="let s of shows" type="button" class="tr-chip" [class.is-on]="show === s" [attr.aria-pressed]="show === s" [attr.data-show]="s || 'all'" (click)="pick(s)">
          {{ 'TRN.show_' + (s || 'all') | translate }}
        </button>
      </div>

      <ts-error *ngIf="error" [error]="error" (retry)="load()"></ts-error>
      <ts-loading *ngIf="loading && !page"></ts-loading>
      <ng-container *ngIf="page as p">
        <ts-empty *ngIf="!p.data.length" icon="ti ti-language" [message]="(q.trim() || show ? 'TRN.noneFiltered' : 'TRN.none') | translate"></ts-empty>
        <div class="tr-list" *ngIf="p.data.length" [class.is-loading]="loading">
          <button *ngFor="let r of p.data" type="button" class="tr-row" [disabled]="!canEdit" [attr.data-row]="r.id" (click)="edit(r)">
            <span class="tr-text" dir="rtl" lang="ar">{{ r.arabic }}</span>
            <span class="tr-text tr-en" dir="ltr" lang="en">{{ r.english }}</span>
            <span class="tr-foot">
              <ts-pill *ngIf="r.isEdited" tone="ok">{{ 'TRN.edited' | translate }}</ts-pill>
              <small>{{ r.editedByName ? r.editedByName + ' · ' : '' }}{{ at(r.updatedAt) }}</small>
              <i *ngIf="canEdit" class="ti ti-pencil" aria-hidden="true"></i>
            </span>
          </button>
        </div>
        <div class="tr-pager" *ngIf="p.itemsCount > 0">
          <span>{{ 'OPS.pageOf' | translate: { from: num((pageIndex - 1) * pageSize + 1), to: num((pageIndex - 1) * pageSize + p.data.length), count: num(p.itemsCount) } }}</span>
          <div>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || pageIndex <= 1" (click)="go(pageIndex - 1)">{{ 'OPS.prev' | translate }}</button>
            <button type="button" class="btn btn-sm btn-outline-secondary" [disabled]="loading || !p.hasNextPage" (click)="go(pageIndex + 1)" data-next>{{ 'OPS.next' | translate }}</button>
          </div>
        </div>
      </ng-container>
    </div>

    <ts-sheet [open]="!!open" (openChange)="open = null" [title]="'TRN.edit' | translate" [wide]="true">
      <ng-container *ngIf="open as o">
        <div class="ts-field"><span>{{ 'TRN.arabic' | translate }}</span><p class="tr-source" dir="rtl" lang="ar">{{ o.arabic }}</p></div>
        <label class="ts-field"><span>{{ 'TRN.english' | translate }}</span>
          <textarea class="form-control" dir="ltr" lang="en" [rows]="o.arabic.length > 120 ? 10 : 3" [(ngModel)]="english" (ngModelChange)="failed = null" data-english></textarea></label>
        <p *ngIf="slots(o.arabic)" class="ts-muted">{{ 'TRN.slots' | translate }}</p>
        <p *ngIf="problem as k" class="tr-problem" role="alert" data-problem>{{ k | translate: { list: lost.join(' ') } }}</p>
        <ts-error *ngIf="failed" [error]="failed" (retry)="save()"></ts-error>
      </ng-container>
      <div sheet-foot><button type="button" class="btn btn-primary ts-wide-btn" [disabled]="busy || !changed || !!problem" (click)="save()" data-save>{{ 'APP.save' | translate }}</button></div>
    </ts-sheet>
  `,
  styles: [
    `
      .tr-search { margin-bottom: 10px; }
      .tr-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
      .tr-chip { min-height: 36px; padding: 0 14px; border-radius: 999px; border: 1px solid var(--ts-line); background: var(--ts-surface); color: var(--ts-ink-muted); font-weight: 600; font-size: 13px; }
      .tr-chip.is-on { background: var(--ts-selected); color: var(--ts-ink); border-color: var(--ts-navy); }
      .tr-list { background: var(--ts-surface); border: 1px solid var(--ts-line); border-radius: 14px; overflow: hidden; }
      .tr-list.is-loading { opacity: 0.6; }
      .tr-row { width: 100%; display: grid; grid-template-columns: 1fr 1fr; gap: 8px 24px; padding: 14px; border: 0; border-bottom: 1px solid var(--ts-line-table); background: none; color: var(--ts-ink); }
      .tr-row:last-child { border-bottom: 0; }
      .tr-row:not(:disabled):hover { background: var(--ts-hover); }
      .tr-text { text-align: start; white-space: pre-line; overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
      .tr-en { font-weight: 600; }
      .tr-foot { grid-column: 1 / -1; display: flex; align-items: center; gap: 8px; color: var(--ts-ink-faint); font-size: 12.5px; }
      .tr-foot .ti { margin-inline-start: auto; font-size: 16px; }
      @media (max-width: 575.98px) { .tr-row { grid-template-columns: 1fr; } }
      .tr-pager { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 10px 2px; font-size: 13px; color: var(--ts-ink-muted); }
      .tr-pager div { display: flex; gap: 6px; }
      .tr-source { margin: 0; white-space: pre-line; overflow-wrap: anywhere; max-height: 240px; overflow: auto; padding: 10px 12px; border-radius: 10px; background: var(--ts-hover); }
      .tr-problem { color: var(--ts-danger-ink); margin: 6px 0 0; }
    `
  ]
})
export class TranslationsComponent implements OnInit, OnDestroy {
  private readonly api = inject(TranslationsApi);
  private readonly text = inject(StaffText);
  private readonly session = inject(StaffSession);
  readonly pageSize = 30;
  readonly shows: TranslationShow[] = ['', 'auto', 'edited'];
  q = '';
  show: TranslationShow = '';
  page: ApiPage<TranslationRow> | null = null;
  pageIndex = 1;
  loading = false;
  error: unknown = null;
  open: TranslationRow | null = null;
  english = '';
  busy = false;
  failed: unknown = null;
  num = fmtNum;
  private timer?: ReturnType<typeof setTimeout>;
  private rows?: Subscription;

  get canEdit(): boolean {
    return this.session.can(P.travelEdit);
  }

  get changed(): boolean {
    return !!this.open && this.english.trim() !== this.open.english;
  }

  get lost(): string[] {
    return this.open ? lostSlots(this.open.arabic, this.english) : [];
  }

  /** Why this English can't be saved (the server refuses the same). */
  get problem(): string | null {
    if (!this.english.trim()) return 'TRN.empty';
    if (hasArabic(this.english)) return 'TRN.stillArabic';
    return this.lost.length ? 'TRN.lostSlots' : null;
  }

  ngOnInit(): void {
    this.load();
  }

  ngOnDestroy(): void {
    clearTimeout(this.timer);
    this.rows?.unsubscribe();
  }

  slots = (v: string): boolean => /⟦\d+⟧/.test(v);

  typed(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.go(1), 400);
  }

  pick(s: TranslationShow): void {
    this.show = s;
    this.go(1);
  }

  go(i: number): void {
    clearTimeout(this.timer);
    this.pageIndex = Math.max(1, i);
    this.load();
  }

  load(): void {
    this.loading = true;
    this.error = null;
    this.rows?.unsubscribe();
    this.rows = this.api.list(this.q.trim(), this.show, this.pageIndex, this.pageSize).subscribe({
      next: (p) => {
        this.page = p;
        this.loading = false;
      },
      error: (e) => {
        this.page = null;
        this.error = e;
        this.loading = false;
      }
    });
  }

  edit(r: TranslationRow): void {
    this.open = r;
    this.english = r.english;
    this.failed = null;
  }

  save(): void {
    const o = this.open;
    if (!o || this.busy || this.problem) return;
    this.busy = true;
    this.failed = null;
    this.api.save(o.id, this.english.trim()).subscribe({
      next: (saved) => {
        // in its place: the row doesn't jump to the top while the team works down the list
        if (this.page) this.page = { ...this.page, data: this.page.data.map((r) => (r.id === saved.id ? saved : r)) };
        this.busy = false;
        this.open = null;
        this.text.showDone(this.text.tr('TRN.saved'));
      },
      error: (e) => {
        this.busy = false;
        this.failed = e;
      }
    });
  }

  at(v: string): string {
    return fmtDateTime(v, this.text.arabic);
  }
}
