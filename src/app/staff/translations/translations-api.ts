import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { StaffHttp } from '../core/staff-http';
import { ApiPage, asPage } from '../core/query';

// ---- «ترجمة الأبلكيشن» (25 Dec 2026): the English of the customer app. Backend: StaffTranslationsController ----

export interface TranslationRow {
  id: number;
  /** ⟦0⟧ and ⟦1⟧ stand for the numbers: the app puts the real ones in their place. */
  arabic: string;
  english: string;
  /** Written by the team: never translated again by itself. */
  isEdited: boolean;
  editedByName: string | null;
  updatedAt: string;
}

/** '' (all), edited (the team's) or auto (translated by itself). */
export type TranslationShow = '' | 'edited' | 'auto';

const SLOT = /⟦\d+⟧/g;

/** The number places that the Arabic has and the English lost, or the other way round. */
export function lostSlots(arabic: string, english: string): string[] {
  const a = new Set(arabic.match(SLOT) ?? []);
  const e = new Set(english.match(SLOT) ?? []);
  return [...[...a].filter((x) => !e.has(x)), ...[...e].filter((x) => !a.has(x))];
}

export const hasArabic = (v: string): boolean => /[\u0621-\u064A]/.test(v);

@Injectable({ providedIn: 'root' })
export class TranslationsApi {
  private readonly http = inject(StaffHttp);
  private readonly base = '/api/staff/translations';

  list(q: string, show: TranslationShow, pageIndex: number, pageSize: number): Observable<ApiPage<TranslationRow>> {
    return this.http.get<unknown>(this.base, { q, show, pageIndex, pageSize }).pipe(map((d) => asPage<TranslationRow>(d)));
  }

  save(id: number, english: string): Observable<TranslationRow> {
    return this.http.put<TranslationRow>(`${this.base}/${id}`, { english });
  }
}
