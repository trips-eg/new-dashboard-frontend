import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Observable, catchError, throwError } from 'rxjs';
import { TranslateService } from '@ngx-translate/core';
import { environment } from 'src/environments/environment';
import { SKIP_SPINNER } from 'src/app/shared/interceptors/http.interceptor';
import { ApiError, Query } from '../core/staff-http';

/** A place on a ride: where, and its name when known. */
export interface RidePlace {
  lat: number;
  lng: number;
  address?: string | null;
}

/** GET /api/ride/staff/live: who is online and every ride still going on. */
export interface LiveDriver {
  driverId: number;
  name: string;
  kind: string;
  plateNo: string;
  class: string;
  zoneId: number;
  /** free, on_ride, break, charging, no_signal */
  state: string;
  lat?: number | null;
  lng?: number | null;
  energyPct?: number | null;
  lastSeen?: string | null;
  rideId?: number | null;
}

export interface LiveRide {
  id: number;
  code: string;
  status: string;
  zoneId: number;
  vehicleClass: string;
  payment: string;
  manualDispatch: boolean;
  safetyFlag: boolean;
  driverId?: number | null;
  pickup: RidePlace;
  drop: RidePlace;
  requestedAt: string;
  waitingMinutes: number;
}

export interface LiveBoard {
  drivers: LiveDriver[];
  rides: LiveRide[];
}

export interface RidePage<T> {
  number: number;
  pageSize: number;
  total: number;
  items: T[];
}

export interface StaffRideRow {
  id: number;
  code: string;
  status: string;
  requestedAt: string;
  zoneId: number;
  customer: string;
  customerPhone?: string | null;
  driver?: string | null;
  plateNo?: string | null;
  fare: number;
  paymentMethod: string;
  safetyFlag: boolean;
  fraudFlag: boolean;
}

export interface StaffDriverRow {
  id: number;
  userId: number;
  name: string;
  phone?: string | null;
  kind: string;
  status: string;
  homeZoneId: number;
  ratingAvg: number;
  ratingCount: number;
  acceptRate7d: number;
  cancelRate7d: number;
  cashOwed: number;
  online: boolean;
}

export interface ApplicationRow {
  driverId: number;
  name: string;
  phone?: string | null;
  kind: string;
  status: string;
  submittedAt?: string | null;
  overdue: boolean;
  pendingDocuments: number;
}

export interface DocView {
  id: number;
  type: string;
  status: string;
  rejectReason?: string | null;
  expiresAt?: string | null;
  uploadedAt: string;
}

export interface VehicleFileView {
  id: number;
  plateNo: string;
  car: string;
  year: number;
  fuelType: string;
  status: string;
  documents: DocView[];
  missing: string[];
}

export interface DriverFileView {
  driverId: number;
  userId: number;
  name: string;
  phone?: string | null;
  kind: string;
  source: string;
  status: string;
  homeZoneId: number;
  termsAccepted: boolean;
  submittedAt?: string | null;
  overdue: boolean;
  documents: DocView[];
  missing: string[];
  vehicles: VehicleFileView[];
  actions: { kind: string; reason: string; suspendedUntil?: string | null; at: string }[];
  canSubmit: boolean;
  payoutMethod?: string | null;
  payoutAccountMasked?: string | null;
}

export interface SafetyEventView {
  id: number;
  rideId: number;
  rideCode: string;
  kind: string;
  raisedBy: string;
  status: string;
  customerReply?: string | null;
  measure?: number | null;
  place?: RidePlace | null;
  carNow?: RidePlace | null;
  customerName?: string | null;
  customerPhone?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  plateNo?: string | null;
  assignedUserId?: number | null;
  createdAt: string;
  firstResponseAt?: string | null;
}

/** RideStatus numbers (the server reads enums in queries as numbers or names). */
export const RIDE_STATUS_NO: Record<string, number> = {
  scheduled: 1,
  searching: 2,
  accepted: 3,
  arrived: 4,
  started: 5,
  completed: 6,
  cancelled: 7,
  no_show: 8,
  dispatch_failed: 9,
  awaiting_payment: 10
};

/** RideDriverStatus numbers, for the status change and the filters. */
export const DRIVER_STATUS_NO: Record<string, number> = {
  applicant: 1,
  under_review: 2,
  inspection: 3,
  training: 4,
  active: 5,
  suspended: 6,
  ended: 7
};

/** "UnderReview", "under_review" and "underreview" are one key: lower case, no underscores. */
export function key(v: string | null | undefined): string {
  return (v ?? '').replace(/_/g, '').toLowerCase();
}

/**
 * The TRIPS Ride server (Trips.Ride, its own host): the staff endpoints under /api/ride/staff. It reads the same
 * sign-in token as the Web API (the interceptor adds it) and checks the role's Ride* permissions itself. Answers
 * are plain JSON; refusals are { code, message } with the HTTP status.
 */
@Injectable({ providedIn: 'root' })
export class RideApi {
  private readonly http = inject(HttpClient);
  private readonly translate = inject(TranslateService);
  private readonly base = ((environment as { rideUrl?: string }).rideUrl ?? 'https://ride-api.trips.eg/').replace(/\/?$/, '/');

  private headers(): HttpHeaders {
    const ar = (this.translate.currentLang ?? 'ar') !== 'en';
    return new HttpHeaders({ 'Accept-Language': ar ? 'ar-EG' : 'en-US', [SKIP_SPINNER]: '1' });
  }

  private params(q?: Query): HttpParams {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(q ?? {})) {
      if (v === null || v === undefined || v === '') continue;
      p = p.set(k, String(v));
    }
    return p;
  }

  private toError(e: unknown): ApiError {
    if (e instanceof HttpErrorResponse) {
      const path = e.url ? e.url.slice(e.url.indexOf('/api/')).split('?')[0] : null;
      if (e.status === 0) return new ApiError(0, 'NETWORK', null, null, path);
      const body = e.error && typeof e.error === 'object' && !(e.error instanceof Blob) ? e.error : null;
      if (e.status === 403) return new ApiError(403, 'RIDE_DENIED', this.translate.instant('RIDE.denied'), null, path);
      return new ApiError(e.status, body?.code ?? (e.status === 401 ? 'UNAUTHORIZED' : 'UNEXPECTED'), body?.message ?? null, body, path);
    }
    return new ApiError(null, 'UNEXPECTED', null);
  }

  private get<T>(path: string, q?: Query): Observable<T> {
    return this.http.get<T>(this.base + path, { params: this.params(q), headers: this.headers() }).pipe(catchError((e) => throwError(() => this.toError(e))));
  }

  private post<T>(path: string, body: unknown = {}): Observable<T> {
    return this.http.post<T>(this.base + path, body, { headers: this.headers() }).pipe(catchError((e) => throwError(() => this.toError(e))));
  }

  board(zoneId?: number | null): Observable<LiveBoard> {
    return this.get('api/ride/staff/live', { zoneId });
  }

  assign(rideId: number, driverId: number, reason: string): Observable<unknown> {
    return this.post(`api/ride/staff/rides/${rideId}/assign`, { driverId, reason });
  }

  cancel(rideId: number, reason: string): Observable<unknown> {
    return this.post(`api/ride/staff/rides/${rideId}/cancel`, { reason });
  }

  rides(q: { code?: string; phone?: string; status?: number | null; from?: string; to?: string; page?: number }): Observable<RidePage<StaffRideRow>> {
    return this.get('api/ride/staff/rides', q);
  }

  ride(id: number): Observable<any> {
    return this.get(`api/ride/staff/rides/${id}`);
  }

  applications(status?: number | null): Observable<ApplicationRow[]> {
    return this.get('api/ride/staff/drivers/applications', { status });
  }

  drivers(q: { status?: number | null; q?: string; page?: number }): Observable<RidePage<StaffDriverRow>> {
    return this.get('api/ride/staff/drivers', q);
  }

  driver(id: number): Observable<DriverFileView> {
    return this.get(`api/ride/staff/drivers/${id}`);
  }

  /** A driver's or a car's paper, as a file to open (it needs the sign-in token, so it is fetched, not linked). */
  document(kind: 'driver' | 'vehicle', id: number): Observable<Blob> {
    return this.http
      .get(this.base + `api/ride/staff/documents/${kind}/${id}`, { headers: this.headers(), responseType: 'blob' })
      .pipe(catchError((e) => throwError(() => this.toError(e))));
  }

  review(kind: 'driver' | 'vehicle', id: number, accept: boolean, reason: string | null, expiresAt: string | null): Observable<unknown> {
    return this.post(`api/ride/staff/documents/${kind}/${id}/review`, { accept, reason, expiresAt });
  }

  setStatus(driverId: number, status: number, reason: string): Observable<unknown> {
    return this.post(`api/ride/staff/drivers/${driverId}/status`, { status, reason });
  }

  safety(): Observable<SafetyEventView[]> {
    return this.get('api/ride/staff/safety');
  }

  take(eventId: number): Observable<unknown> {
    return this.post(`api/ride/staff/safety/${eventId}/take`);
  }

  closeSafety(eventId: number, note: string | null): Observable<unknown> {
    return this.post(`api/ride/staff/safety/${eventId}/close`, { note });
  }

  tickets(status?: number | null): Observable<TicketView[]> {
    return this.get('api/ride/staff/tickets', { status });
  }

  /** kind: TICKET_ACTION numbers. A refund over 200 EGP waits for a second person (RideSupport.Refund). */
  ticketAction(ticketId: number, kind: number, text: string | null, amount: number | null): Observable<TicketView> {
    return this.post(`api/ride/staff/tickets/${ticketId}/actions`, { kind, text, amount });
  }

  approveRefund(actionId: number): Observable<TicketView> {
    return this.post(`api/ride/staff/tickets/actions/${actionId}/approve`);
  }

  /** What a fleet shift's driver should hand in (cash rides minus what was paid out). */
  shiftCash(shiftId: number): Observable<{ shiftId: number; expected: number }> {
    return this.get(`api/ride/staff/shifts/${shiftId}/cash`);
  }

  handover(shiftId: number, received: number, note: string | null): Observable<unknown> {
    return this.post('api/ride/staff/cash/handovers', { shiftId, received, note });
  }

  /** A partner paying in the cash they hold: method is DEPOSIT_METHOD. */
  deposit(driverId: number, amount: number, method: number, reference: string | null): Observable<unknown> {
    return this.post('api/ride/staff/cash/deposits', { driverId, amount, method, reference });
  }

  settlements(status?: number | null): Observable<SettlementView[]> {
    return this.get('api/ride/staff/settlements', { status });
  }

  /** Builds the drafts for every driver for [from..to] (yyyy-mm-dd). */
  runSettlements(from: string, to: string): Observable<unknown> {
    return this.post('api/ride/staff/settlements/run', { from, to });
  }

  /** The CSV for the bank (payout accounts included), as a file. */
  exportSettlements(status: number): Observable<Blob> {
    return this.http
      .get(this.base + 'api/ride/staff/settlements/export', { params: this.params({ status }), headers: this.headers(), responseType: 'blob' })
      .pipe(catchError((e) => throwError(() => this.toError(e))));
  }

  settlementPaid(id: number, reference: string): Observable<unknown> {
    return this.post(`api/ride/staff/settlements/${id}/paid`, { reference });
  }
}

export interface TicketActionView {
  id: number;
  kind: string;
  amount?: number | null;
  text?: string | null;
  approved: boolean;
  createdAt: string;
}

export interface TicketView {
  id: number;
  rideId?: number | null;
  type: string;
  source: string;
  status: string;
  text: string;
  dueAt: string;
  overdue: boolean;
  resolution?: string | null;
  lostItem?: { item?: string | null; found?: boolean | null; returnAt?: string | null; returnPlace?: string | null } | null;
  actions: TicketActionView[];
}

export interface SettlementView {
  id: number;
  driverId: number;
  driverName: string;
  phone?: string | null;
  payoutMethod?: string | null;
  from: string;
  to: string;
  amount: number;
  status: string;
  reference?: string | null;
  paidAt?: string | null;
}

export const TICKET_STATUS_NO: Record<string, number> = { new: 1, in_progress: 2, waiting_customer: 3, resolved: 4 };
export const TICKET_ACTION = { note: 1, reply: 2, refund: 3, feeWaived: 4, statusChange: 5 } as const;
export const DEPOSIT_METHOD: Record<string, number> = { office: 1, instapay: 2, bank: 3, mobilewallet: 4 };
export const SETTLEMENT_STATUS_NO: Record<string, number> = { draft: 1, paid: 2, cancelled: 3 };
/** A refund above this waits for a second person (RideOptions.RefundApprovalOver). */
export const REFUND_APPROVAL_OVER = 200;
