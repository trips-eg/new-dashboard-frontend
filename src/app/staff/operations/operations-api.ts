import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { StaffHttp } from '../core/staff-http';
import { ApiPage, asPage } from '../core/query';

// ---- «سجل العمليات» (24 Dec 2026): who added, changed or deleted what. Backend: StaffOperationsController ----

export interface OperationLine {
  /** changed, added, removed, set (a new thing's data) or more (the rest was left out). */
  kind: string;
  /** Ready to show, in the screen's language: «تذكرة · VIP · السعر». */
  label: string;
  from: string | null;
  to: string | null;
  /** A password or a key: it changed, and its value is not kept. */
  hidden: boolean;
}

export interface OperationRow {
  id: number;
  at: string;
  userId: number;
  userName: string;
  isPartner: boolean;
  companyName: string | null;
  action: string;
  actionText: string;
  area: string;
  areaText: string;
  entityType: string;
  entityTypeText: string;
  entityId: number | null;
  entityName: string;
  entityDeleted: boolean;
  source: string;
  lines: OperationLine[];
}

export interface OperationPerson {
  userId: number;
  userName: string;
  isPartner: boolean;
  companyName: string | null;
  total: number;
  created: number;
  updated: number;
  deleted: number;
  other: number;
  lastAt: string | null;
}

export interface OperationSummary {
  people: OperationPerson[];
  actions: { key: string; name: string }[];
  areas: { key: string; name: string }[];
}

export interface ItemOperations {
  createdBy: string | null;
  createdAt: string | null;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
  total: number;
  operations: OperationRow[];
}

export interface OperationFilters {
  userId: number | null;
  action: string;
  area: string;
  team: string;
  from: string;
  to: string;
  q: string;
}

/** The page of the thing an operation was done to; null when it has none or is gone. */
export function operationLink(o: OperationRow): string | null {
  if (!o.entityId || o.entityDeleted) return null;
  switch (o.entityType) {
    case 'trip':
      return `/a/products/trips/${o.entityId}`;
    case 'outing':
      return `/a/products/outings/${o.entityId}`;
    case 'hajj':
      return `/a/products/hajj/${o.entityId}`;
    case 'hotel':
      return `/a/products/hotels/${o.entityId}`;
    case 'restaurant':
      return `/a/products/restaurants/${o.entityId}`;
    case 'booking':
      return `/a/bookings/${o.entityId}`;
    case 'partner':
      return `/a/more/vendors/${o.entityId}`;
    case 'custom-trip':
      return `/a/more/custom-requests/${o.entityId}`;
  }
  return null;
}

export type OperationTone = 'ok' | 'info' | 'danger' | 'pending' | 'neutral';

export function operationTone(action: string): OperationTone {
  if (['create', 'publish', 'approve', 'confirm', 'activate', 'unblock'].includes(action)) return 'ok';
  if (['delete', 'reject', 'cancel', 'block'].includes(action)) return 'danger';
  if (['hide', 'deactivate', 'refund', 'balance', 'password'].includes(action)) return 'pending';
  return action === 'update' ? 'info' : 'neutral';
}

@Injectable({ providedIn: 'root' })
export class OperationsApi {
  private readonly http = inject(StaffHttp);
  private readonly base = '/api/staff/operations';

  list(f: OperationFilters, pageIndex: number, pageSize: number): Observable<ApiPage<OperationRow>> {
    return this.http.get<unknown>(this.base, { ...f, pageIndex, pageSize }).pipe(map((d) => asPage<OperationRow>(d)));
  }

  summary(f: OperationFilters): Observable<OperationSummary> {
    return this.http.get<OperationSummary>(`${this.base}/summary`, { area: f.area, team: f.team, from: f.from, to: f.to, q: f.q });
  }

  item(type: string, id: number, take: number): Observable<ItemOperations> {
    return this.http.get<ItemOperations>(`${this.base}/item/${type}/${id}`, { take });
  }
}
