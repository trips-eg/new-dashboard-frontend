import { Injectable, inject } from '@angular/core';
import { HttpHeaders } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { StaffHttp } from '../core/staff-http';
import { ApiPage, ListResult, StaffQuery, asPage, queryJson } from '../core/query';

/** StaffBookingCustomerDto. */
export interface BookingCustomer {
  id: number;
  name: string;
  phone?: string | null;
  email?: string | null;
  /** Null for a vendor (historyHidden): they don't see the customer's history with Trips. */
  bookingsCount: number | null;
  completedCount: number | null;
  /** Completed bookings made before this one: «حجز قبل كده N مرة» on the card. */
  completedBefore?: number | null;
  cancelledCount?: number | null;
  historyHidden?: boolean;
  /** True for a vendor 7 days after the booking: phone and email are no longer sent. */
  contactHidden?: boolean;
}

/** StaffBookingItemDto: one reservation inside a booking. */
/** One ticket type of a booking item. `children` are not in `count`: they came with the ticket, each with an age. */
export interface BookingTicketLine {
  name: string;
  count: number;
  children?: number;
  childAges?: number[] | null;
  childrenPrice?: number;
}

export interface BookingItem {
  itemType: number;
  itemId: number;
  name: string;
  vendorName?: string | null;
  travelDate?: string | null;
  from?: string | null;
  to?: string | null;
  adults: number;
  childs: number;
  childAges?: number[];
  ticketName?: string | null;
  quantity?: number | null;
  /** Each ticket type with how many; a trip's ticket also carries the children who came with it (26 Dec 2026). */
  tickets?: BookingTicketLine[] | null;
  /**
   * Outings, in the details (30 Dec 2026): what the customer added to the ticket, with how many and the price of one when
   * it was booked. Admins and the vendor.
   */
  addOns?: { addOnId?: number; name: string; count: number; price: number }[] | null;
  /**
   * Admins only, in the details (25 Dec 2026): the number on the customer's own ticket («كود التأكيد» in their app), the
   * one the scanner takes. A restaurant order has its own ticketCode instead.
   */
  ticketNumber?: number | null;
  /** Outings (30 Dec 2026): the ticket was checked in at the gate (a settlement alone does not count), and when. */
  scanned?: boolean | null;
  scannedAt?: string | null;
  /** Outings, admins only (25 Dec 2026): the code of each ticket of this reservation, in the details. A vendor gets none. */
  ticketCodes?: { code: string; isUsed?: boolean; usedAt?: string | null }[] | null;
  gatheringPoint?: { name?: string } | null;
  productPrice: number;
  clientPaid: number;
  /**
   * The time the customer goes, "HH:mm" (20 Dec 2026): an outing's picked time (or its slot's), a restaurant table's
   * or a timed pickup's. Null: no time was picked.
   */
  startTime?: string | null;
  /** An outing's end time, "HH:mm". */
  endTime?: string | null;
  /** A restaurant order (StaffRestaurantBookingDto). */
  restaurant?: BookingRestaurant | null;
}

/** StaffRestaurantBookingDto: what Trips Staff shows of a restaurant order. */
export interface BookingRestaurant {
  /** «دليفري» / «استلام من الفرع» / «ترابيزة». */
  kind: string;
  /** How the rest is paid, in Arabic. */
  payment?: string | null;
  /** What the cashier or the courier collects. */
  dueAtRestaurant?: number | null;
  ticketCode?: string | null;
  /** «شغّال», «اتستخدم» or «ملغي». */
  state?: string | null;
  redeemedAt?: string | null;
  deliveryArea?: string | null;
  deliveryAddress?: string | null;
  /** No time picked: the ticket works any time until validUntil. */
  anyTime?: boolean;
  validUntil?: string | null;
  notes?: string | null;
  isTable?: boolean;
  isPickup?: boolean;
  /** «أول ما يجهز»: a pickup with no time picked. */
  pickupAsap?: boolean;
  /** 28 Dec 2026: a delivery; without a picked time «في أقرب وقت», with the window the customer was told. */
  isDelivery?: boolean;
  deliveryAsap?: boolean;
  expectedFrom?: string | null;
  expectedTo?: string | null;
  /** The customer's rating, 1–5, and their note (20 Dec 2026). */
  rating?: number | null;
  ratingNote?: string | null;
  ratedAt?: string | null;
}

/** StaffBookingRowDto (bookings list). */
export interface BookingRow {
  id: number;
  reference: string;
  createDate: string;
  status: number;
  statusName: string;
  payMethod?: number | null;
  payMethodName?: string | null;
  /** easykash · instapay · wallet · none (computed by the backend). */
  payChannel: string;
  hasPaymentProof: boolean;
  customer: BookingCustomer;
  items: BookingItem[];
  coupon?: { code?: string } | null;
  /** The price before the coupon and the bonus (20 Dec 2026); the list strikes it when it is more than netTotal. */
  subtotal: number;
  couponDiscount: number;
  paidFromBonus: number;
  paidFromWallet: number;
  netTotal: number;
}

/** StaffBookingDetailsDto. */
export interface BookingDetails {
  id: number;
  reference: string;
  createDate: string;
  status: number;
  statusName: string;
  payMethod?: number | null;
  payChannel: string;
  paymentProofImageUrl?: string | null;
  instaPay?: { expectedAmount?: number; accountNumber?: string; waitingMinutes?: number } | null;
  customer: BookingCustomer;
  items: BookingItem[];
  /**
   * The bill (20 Dec 2026): lines + fees − coupon − paidFromBonus = netTotal. A line can be negative (a deposit
   * booking's «الباقي بعد العربون»); paidFromWallet is the part of netTotal paid from the wallet, not a discount.
   */
  money: {
    lines?: { label: string; amount: number }[];
    fees?: number;
    coupon?: { code?: string; discount?: number } | null;
    paidFromBonus?: number;
    paidFromWallet?: number;
    netTotal?: number;
  };
  emails: { to?: string; date?: string; isSend?: boolean }[];
  actions: {
    canConfirmInstaPay?: boolean;
    canCancelInstaPay?: boolean;
    canResendEmail?: boolean;
    /** Pending card / cash booking (not a draft): an admin confirms it as paid outside the app. */
    canConfirmPending?: boolean;
    /** Pending, confirmed or paid (InstaPay pending has its own cancel). */
    canCancel?: boolean;
    isPaid?: boolean;
    /** A paid (completed) InstaPay booking, admins: cancel it with the money to the wallet or back by hand. */
    canCancelPaidInstaPay?: boolean;
    /** With canCancelPaidInstaPay: what a refund to the customer's wallet gives back. */
    paidInstaPayWalletRefund?: number | null;
  };
  /** An admin's cancel of a paid InstaPay booking: why, who, when and where the money went. */
  cancellation?: { reason?: string | null; at: string; byName?: string | null; toWallet: boolean } | null;
}

/** The body of a paid InstaPay booking's cancel: where the money goes and the optional reason (blank = none). */
export function paidInstaPayCancelBody(refundToWallet: boolean, reason?: string | null): { refundToWallet: boolean; reason: string | null } {
  const r = (reason ?? '').trim();
  return { refundToWallet, reason: r ? r : null };
}

/** StaffItemType → the BookingType numbers CheckoutSummaryRequest.itemType uses (Travel 2, Hajj 3, Outing 4). */
export function checkoutType(staffType: number): number {
  return staffType === 1 ? 2 : staffType === 2 ? 4 : staffType === 4 ? 3 : 1;
}

/** The staff bookings endpoints (StaffBookingsController) and the InstaPay review (CustomerBookingController). */
@Injectable({ providedIn: 'root' })
export class BookingsApi {
  private readonly http = inject(StaffHttp);

  list(q: StaffQuery): Observable<ListResult<BookingRow>> {
    return this.http.post<any>('/api/staff/bookings/list', queryJson(q)).pipe(map((d) => ({ page: asPage<BookingRow>(d) })));
  }

  details(id: number): Observable<BookingDetails> {
    return this.http.get<BookingDetails>(`/api/staff/bookings/${id}`);
  }

  resendEmail(id: number, toVendor = true): Observable<unknown> {
    return this.http.post(`/api/staff/bookings/${id}/resend-email`, { toCustomer: true, toVendor });
  }

  /** PUT /api/CustomerBooking/ConfirmInstaPayBooking/?id= (Booking.Edit). Confirms and emails customer and vendor. */
  confirmInstaPay(id: number): Observable<unknown> {
    return this.http.put('/api/CustomerBooking/ConfirmInstaPayBooking/', {}, { id });
  }

  cancelInstaPay(id: number): Observable<unknown> {
    return this.http.put('/api/CustomerBooking/CancelInstaPayBooking/', {}, { id });
  }

  /** POST /api/staff/bookings/{id}/confirm (Booking.Edit, admins): a pending booking paid outside the app; emails it. */
  confirmPending(id: number): Observable<{ status: number; emailSent: boolean }> {
    return this.http.post(`/api/staff/bookings/${id}/confirm`);
  }

  /** POST /api/staff/bookings/{id}/cancel (Booking.Edit, admins): seats back, wallet / bonus part back to the wallet. */
  cancelBooking(id: number): Observable<unknown> {
    return this.http.post(`/api/staff/bookings/${id}/cancel`);
  }

  /**
   * POST /api/staff/bookings/{id}/cancel-paid-instapay (admins, 15 Dec 2026): a paid InstaPay booking is cancelled and
   * its seats come back; refundToWallet sends what was paid to the customer's wallet (needs Booking.Refund), otherwise
   * the money goes back by hand through InstaPay.
   */
  cancelPaidInstaPay(id: number, refundToWallet: boolean, reason?: string | null): Observable<{ status: number }> {
    return this.http.post(`/api/staff/bookings/${id}/cancel-paid-instapay`, paidInstaPayCancelBody(refundToWallet, reason));
  }

  /** POST /api/staff/bookings/quote: runs the customer checkout for that customer. Every amount comes from it. */
  quote(body: unknown): Observable<any> {
    return this.http.post('/api/staff/bookings/quote', body);
  }

  /** POST /api/staff/bookings/pay (multipart). The same Idempotency-Key is sent again on a retry. */
  pay(o: { customerId: number; bookingId: number; channel: string; payMethod?: number | null; receipt?: File | null; idempotencyKey: string }): Observable<any> {
    const form = new FormData();
    form.append('CustomerId', String(o.customerId));
    form.append('BookingId', String(o.bookingId));
    form.append('Channel', o.channel);
    if (o.payMethod != null) form.append('PayMethod', String(o.payMethod));
    if (o.receipt) form.append('File', o.receipt, o.receipt.name);
    return this.http.formWithHeaders('POST', '/api/staff/bookings/pay', form, new HttpHeaders({ 'Idempotency-Key': o.idempotencyKey }));
  }

  /** Product details for the booking wizard (dates, tickets, rooms). */
  product(staffType: number, id: number): Observable<any> {
    const path = staffType === 1 ? '/api/Travels/GetTravelById/' : staffType === 2 ? '/api/Outings/GetOutingById/' : '/api/Hajj/GetHajjById/';
    return this.http.get(path, { id });
  }

  gatheringPoints(staffType: number, id: number): Observable<any[]> {
    return this.http.get<any[]>(`/api/staff/items/${staffType}/${id}/gathering-points`).pipe(map((d) => d ?? []));
  }

  searchUsers(q: string): Observable<any[]> {
    return this.http.get<any[]>('/api/staff/users/search', { q, take: 20 }).pipe(map((d) => d ?? []));
  }
}

export type { ApiPage };

/** A link to the bookings list showing exactly the bookings behind a number (openBookings in the app). */
export function bookingsLink(title: string, filters: { field: string; op: string; values: string[] }[], vendor = false): any[] {
  return [vendor ? '/v/bookings' : '/a/bookings', { t: title, f: JSON.stringify(filters) }];
}
