import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { StaffHttp } from '../../core/staff-http';

/**
 * «شكاوى المطاعم» (11 Dec 2026): a customer's «الأوردر فيه مشكلة» on a paid restaurant booking. The restaurant marks it
 * «المطعم شافها» in Trips Partners; the Trips team follows it up and closes it here. Web API, docs/restaurant-delivery-api.md
 * (the complaints section) of the backend.
 */

export type ComplaintStatus = 'new' | 'seen' | 'resolved';
export const COMPLAINT_STATUSES: ComplaintStatus[] = ['new', 'seen', 'resolved'];

export interface Complaint {
  bookingId: number;
  orderNumber: string | null;
  restaurantId: number | null;
  restaurantName: string | null;
  branchId: number | null;
  branchName: string | null;
  restaurantPhone: string | null;
  /** dineIn | delivery | pickup. */
  kind: string | null;
  reservedFor: string | null;
  total: number | null;
  currency: string | null;
  customerName: string | null;
  customerPhone: string | null;
  text: string;
  createdAt: string | null;
  status: ComplaintStatus;
  seenAt: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
}

export interface ComplaintsPage {
  items: Complaint[];
  total: number;
  /** The counts of every status, before the filters. */
  newCount: number;
  seenCount: number;
  resolvedCount: number;
  /** The restaurants of the filter. */
  restaurants: { id: number; name: string }[];
}

export interface ComplaintsQuery {
  status: ComplaintStatus | null;
  restaurantId: number | null;
}

/** "new" | "seen" | "resolved", whatever the case; anything else reads as new. */
export function complaintStatus(raw: unknown): ComplaintStatus {
  const s = String(raw ?? '').trim().toLowerCase();
  return s === 'seen' || s === 'resolved' ? s : 'new';
}

const num = (v: unknown): number | null => (v == null || v === '' || isNaN(+v) ? null : +v);
const str = (v: unknown): string | null => (v == null || String(v).trim() === '' ? null : String(v));

export function toComplaint(d: any): Complaint {
  return {
    bookingId: +d?.bookingId,
    orderNumber: str(d?.orderNumber),
    restaurantId: num(d?.restaurantId),
    restaurantName: str(d?.restaurantName),
    branchId: num(d?.branchId),
    branchName: str(d?.branchName),
    restaurantPhone: str(d?.restaurantPhone),
    kind: str(d?.kind),
    reservedFor: str(d?.reservedFor),
    total: num(d?.total),
    currency: str(d?.currency),
    customerName: str(d?.customerName),
    customerPhone: str(d?.customerPhone),
    text: String(d?.text ?? ''),
    createdAt: str(d?.createdAt),
    status: complaintStatus(d?.status),
    seenAt: str(d?.seenAt),
    resolvedAt: str(d?.resolvedAt),
    resolvedBy: str(d?.resolvedBy)
  };
}

export function toComplaintsPage(d: any): ComplaintsPage {
  const items = (Array.isArray(d?.items) ? d.items : []).map(toComplaint);
  return {
    items,
    total: num(d?.total) ?? items.length,
    newCount: num(d?.newCount) ?? 0,
    seenCount: num(d?.seenCount) ?? 0,
    resolvedCount: num(d?.resolvedCount) ?? 0,
    restaurants: (Array.isArray(d?.restaurants) ? d.restaurants : [])
      .filter((r: any) => r?.id != null)
      .map((r: any) => ({ id: +r.id, name: String(r.name ?? '') }))
  };
}

/** The "tel:" link of a phone number: its digits and a leading +, Arabic digits read as Latin; null when there are none. */
export function telHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const latin = phone.replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0));
  const digits = latin.replace(/[^\d+]/g, '').replace(/(?!^)\+/g, '');
  return /\d/.test(digits) ? `tel:${digits}` : null;
}

@Injectable({ providedIn: 'root' })
export class ComplaintsApi {
  private readonly http = inject(StaffHttp);

  /** GET staff/restaurants/complaints?status=&restaurantId=: newest first; an admin sees the market of the switch. */
  list(q: ComplaintsQuery): Observable<ComplaintsPage> {
    const query: Record<string, string | number> = {};
    if (q.status) query['status'] = q.status;
    if (q.restaurantId != null) query['restaurantId'] = q.restaurantId;
    return this.http.get<any>('/api/staff/restaurants/complaints', query).pipe(map(toComplaintsPage));
  }

  /** POST staff/restaurants/complaints/{bookingId}/resolve: the Trips team's «اتحلّت» (Company.Create); again: no change. */
  resolve(bookingId: number): Observable<Complaint> {
    return this.http.post<any>(`/api/staff/restaurants/complaints/${bookingId}/resolve`, {}).pipe(map(toComplaint));
  }
}
