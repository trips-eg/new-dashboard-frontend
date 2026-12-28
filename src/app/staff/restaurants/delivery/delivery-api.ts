import { Injectable, inject } from '@angular/core';
import { Observable, catchError, map, of, shareReplay, switchMap, throwError } from 'rxjs';
import { ApiError, StaffHttp } from '../../core/staff-http';
import { apiDate } from '../../core/format';
import { RestaurantsApi, StaffRestaurant } from '../restaurants-api';

/**
 * Restaurant delivery from branches (10 Dec 2026): the screens Trips Partners got on 8–10 Dec 2026
 * (lib/features/restaurants/delivery), here for the Trips team (and a vendor on its own restaurants). The calls and
 * the JSON follow the app's delivery_api.dart / delivery_models.dart and the backend's docs/restaurant-delivery-api.md
 * («Staff endpoints», «Phase 2», «Extra minutes»): StaffRestaurantDeliveryController under /api/staff/restaurants.
 */

type Json = Record<string, any>;

// ---------------- small readers (the app's Json getters) ----------------

const num = (v: unknown, d = 0): number => (typeof v === 'number' && !isNaN(v) ? v : typeof v === 'string' && v.trim() && !isNaN(+v) ? +v : d);
const numOrNull = (v: unknown): number | null => (v == null || v === '' ? null : typeof v === 'number' ? v : isNaN(+String(v)) ? null : +String(v));
const str = (v: unknown, d = ''): string => (v == null ? d : String(v));
const strOrNull = (v: unknown): string | null => (v == null || v === '' ? null : String(v));
const bool = (v: unknown, d = false): boolean => (v == null ? d : v === true || v === 'true' || v === 1);
const list = <T>(v: unknown, f: (j: Json) => T): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').map((x) => f(x as Json)) : []);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => x != null).map(String) : []);

// ---------------- markets and times ----------------

/** The two markets a branch can be in («مصر · بالجنيه» / «السعودية · بالريال»). */
export type BranchMarket = 'Egypt' | 'SaudiArabia';
export const marketOf = (v: unknown): BranchMarket => (v === 'SaudiArabia' ? 'SaudiArabia' : 'Egypt');

/** "HH:mm" from minutes after midnight (after midnight is fine: a branch closing at 01:00). */
export function hm(minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  return `${String(h).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

export function minutesOf(v: string | null | undefined): number | null {
  const m = /^(\d{1,2}):(\d{2})/.exec((v ?? '').trim());
  if (!m) return null;
  const h = +m[1];
  const mi = +m[2];
  return h < 24 && mi < 60 ? h * 60 + mi : null;
}

/** "12:00:00" → "12:00". */
export const hhmm = (v: unknown, d = ''): string => (v == null || v === '' ? d : String(v).slice(0, 5));

// ---------------- branches and their accounts ----------------

/** RestaurantBranchDto: the branch, its delivery switch and hours, its account and today's counts. */
export interface Branch {
  id: number;
  name: string;
  market: BranchMarket;
  city: string;
  area: string;
  address: string;
  phone: string;
  isActive: boolean;
  deliveryEnabled: boolean;
  /** The branch's pin (null until «مكان الفرع وعنوانه»); the delivery time counts from it. */
  latitude: number | null;
  longitude: number | null;
  hasPin: boolean;
  mapLink: string | null;
  opensAt: string;
  closesAt: string;
  deliveryFrom: string;
  deliveryTo: string;
  deliveryDays: number[];
  /** The branch account's username (null until «هات اليوزرات»). */
  username: string | null;
  accountActive: boolean;
  lastLoginAt: string | null;
  /** «الفرع بيستقبل طلبات» / «واقف مؤقتًا · بيرجع 9:40». */
  acceptingOrders: boolean;
  pausedUntil: string | null;
  ordersNew: number;
  ordersPreparing: number;
  zonesCount: number;
}

export function toBranch(j: Json): Branch {
  const lat = numOrNull(j['latitude']);
  const lng = numOrNull(j['longitude']);
  return {
    id: num(j['id']),
    name: str(j['name']),
    market: marketOf(j['market']),
    city: str(j['city']),
    area: str(j['area']),
    address: str(j['address']),
    phone: str(j['phone']),
    isActive: bool(j['isActive'], true),
    deliveryEnabled: bool(j['deliveryEnabled']),
    latitude: lat,
    longitude: lng,
    hasPin: lat != null && lng != null,
    mapLink: strOrNull(j['mapLink']),
    opensAt: hhmm(j['opensAt']),
    closesAt: hhmm(j['closesAt']),
    deliveryFrom: hhmm(j['deliveryFrom']),
    deliveryTo: hhmm(j['deliveryTo']),
    deliveryDays: Array.isArray(j['deliveryDays']) ? j['deliveryDays'].map((d: unknown) => num(d)) : [],
    username: strOrNull(j['username']),
    accountActive: bool(j['accountActive'], true),
    lastLoginAt: strOrNull(j['lastLoginAt']),
    acceptingOrders: bool(j['acceptingOrders'], true),
    pausedUntil: strOrNull(j['pausedUntil']),
    ordersNew: num(j['ordersNew']),
    ordersPreparing: num(j['ordersPreparing']),
    zonesCount: num(j['zonesCount'])
  };
}

/** What «احفظ» sends for a branch (BranchAdd). Days: 0 = Saturday … 6 = Friday. */
export interface BranchInput {
  name: string;
  market: BranchMarket;
  city: string;
  area: string;
  address: string;
  phone: string;
  mapLink: string;
  opensAt: string;
  closesAt: string;
  deliveryEnabled: boolean;
  deliveryEveryDay: boolean;
  deliveryDays: number[];
  deliveryFrom: string;
  deliveryTo: string;
}

export function emptyBranchInput(): BranchInput {
  return {
    name: '',
    market: 'Egypt',
    city: '',
    area: '',
    address: '',
    phone: '',
    mapLink: '',
    opensAt: '10:00',
    closesAt: '01:00',
    deliveryEnabled: true,
    deliveryEveryDay: true,
    deliveryDays: [0, 1, 2, 3, 4, 5, 6],
    deliveryFrom: '12:00',
    deliveryTo: '23:30'
  };
}

export function branchInputJson(b: BranchInput): Json {
  return {
    name: b.name.trim(),
    market: b.market,
    city: b.city.trim(),
    area: b.area.trim(),
    address: b.address.trim(),
    phone: b.phone.trim(),
    ...(b.mapLink.trim() ? { mapLink: b.mapLink.trim() } : {}),
    opensAt: b.opensAt,
    closesAt: b.closesAt,
    deliveryEnabled: b.deliveryEnabled,
    ...(b.deliveryEnabled
      ? {
          deliveryDays: b.deliveryEveryDay ? [0, 1, 2, 3, 4, 5, 6] : [...b.deliveryDays].sort((x, y) => x - y),
          deliveryFrom: b.deliveryFrom,
          deliveryTo: b.deliveryTo
        }
      : {})
  };
}

/** A branch account with its password, shown once (after adding, the sheet, «باسورد جديد»). */
export interface BranchAccount {
  branchId: number;
  branchName: string;
  place: string;
  username: string;
  password: string;
  /** The branch's phone, for «ابعت لكل فرع حسابه واتساب». */
  phone: string;
  market: BranchMarket;
}

export function toAccount(j: Json): BranchAccount {
  return {
    branchId: num(j['branchId']),
    branchName: str(j['branchName']),
    place: str(j['place']),
    username: str(j['username']),
    password: str(j['password']),
    phone: str(j['phone']),
    market: marketOf(j['market'])
  };
}

/** A phone as WhatsApp wants it: digits with the country code (010… → 2010…, 05… → 9665…). */
export function waNumber(phone: string, market: BranchMarket): string {
  let d = (phone ?? '').replace(/[٠-٩]/g, (c) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[^0-9]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.startsWith('0')) d = (market === 'SaudiArabia' ? '966' : '20') + d.slice(1);
  return d;
}

/** One row of an uploaded branches sheet, as the server read it («راجع قبل ما تعمل الفروع»). */
export interface BranchSheetRow {
  row: number;
  name: string;
  summary: string;
  /** Why this row won't be made (null = ready). */
  error: string | null;
}

export interface BranchSheet {
  token: string;
  fileName: string;
  rowsCount: number;
  rows: BranchSheetRow[];
  ready: number;
  failed: number;
}

export function toSheet(j: Json): BranchSheet {
  const rows = list(j['rows'], (r) => ({ row: num(r['row']), name: str(r['name']), summary: str(r['summary']), error: strOrNull(r['error']) }));
  const ready = rows.filter((r) => r.error == null).length;
  return { token: str(j['token']), fileName: str(j['fileName']), rowsCount: num(j['rowsCount'], rows.length), rows, ready, failed: rows.length - ready };
}

// ---------------- where a branch delivers ----------------

/** How a branch sets where it delivers: named areas, rings around the branch, or drawn shapes. */
export type ZoneMode = 'areas' | 'circles' | 'drawn';
export const zoneModeOf = (v: unknown): ZoneMode => (v === 'circles' || v === 'drawn' ? v : 'areas');

/** [lat, lng] corners. */
export type Polygon = number[][];

export function polygonOf(v: unknown): Polygon {
  return Array.isArray(v)
    ? v.filter((p) => Array.isArray(p) && p.length >= 2 && typeof p[0] === 'number' && typeof p[1] === 'number').map((p) => [p[0] as number, p[1] as number])
    : [];
}

/** One delivery area of a branch: a named area (its real borders), a ring around the branch, or a drawn shape. */
export interface BranchZone {
  name: string;
  fromKm: number;
  toKm: number;
  fee: number;
  etaMin: number;
  etaMax: number;
  isActive: boolean;
  /** Added on this screen and not saved yet («لسه متضافة»). */
  isNew?: boolean;
  polygon: Polygon;
}

export function newZone(p: Partial<BranchZone> = {}): BranchZone {
  return { name: '', fromKm: 0, toKm: 0, fee: 0, etaMin: 30, etaMax: 45, isActive: true, polygon: [], ...p };
}

export function toZone(j: Json): BranchZone {
  return {
    name: str(j['name']),
    fromKm: num(j['fromKm']),
    toKm: num(j['toKm']),
    fee: num(j['fee']),
    etaMin: num(j['etaMinMinutes'], 30),
    etaMax: num(j['etaMaxMinutes'], 45),
    isActive: bool(j['isActive'], true),
    polygon: polygonOf(j['polygon'])
  };
}

export function zoneJson(z: BranchZone): Json {
  return {
    name: z.name.trim(),
    fromKm: z.fromKm,
    toKm: z.toKm,
    fee: z.fee,
    etaMinMinutes: z.etaMin,
    etaMaxMinutes: z.etaMax,
    isActive: z.isActive,
    ...(z.polygon.length ? { polygon: z.polygon } : {})
  };
}

/** An area found by its name, with its border when Trips has one («النزهة · القاهرة»). */
export interface AreaFound {
  name: string;
  city: string;
  polygon: Polygon;
}

/** A branch's delivery: on or off, and its areas in one of the three ways. */
export interface BranchDelivery {
  enabled: boolean;
  mode: ZoneMode;
  areas: BranchZone[];
  circles: BranchZone[];
  drawn: BranchZone[];
  /** The branch's own area. */
  branchArea: string;
  /** Where the branch is (the centre of the rings). */
  lat: number | null;
  lng: number | null;
}

export function toDelivery(j: Json): BranchDelivery {
  return {
    enabled: bool(j['enabled'], true),
    mode: zoneModeOf(j['mode']),
    areas: list(j['areas'], toZone),
    circles: list(j['circles'], toZone),
    drawn: list(j['drawn'], toZone),
    branchArea: str(j['branchArea']),
    lat: numOrNull(j['latitude']),
    lng: numOrNull(j['longitude'])
  };
}

export function deliveryJson(d: BranchDelivery): Json {
  return {
    enabled: d.enabled,
    mode: d.mode,
    areas: d.areas.map(zoneJson),
    circles: d.circles.map(zoneJson),
    drawn: d.drawn.map(zoneJson)
  };
}

// ---------------- delivery settings ----------------

/** One period of the delivery hours; days 0 = Saturday … 6 = Friday. */
export interface DeliveryPeriod {
  days: number[];
  from: string;
  to: string;
}

/** Our days run Saturday (0) to Friday (6); the server's dayOfWeek is .NET's, Sunday (0) to Saturday (6). */
export const toDayOfWeek = (day: number): number => (day + 6) % 7;
export const fromDayOfWeek = (dow: number): number => (dow + 1) % 7;

/** The server's rows ({dayOfWeek, opens, closes}, one per day) as periods: days with the same hours together. */
export function periodsFromRows(rows: Json[]): DeliveryPeriod[] {
  const byHours = new Map<string, { from: string; to: string; days: number[] }>();
  for (const r of rows) {
    const from = hhmm(r['opens'], '12:00');
    const to = hhmm(r['closes'], '00:00');
    const key = `${from}|${to}`;
    if (!byHours.has(key)) byHours.set(key, { from, to, days: [] });
    const d = fromDayOfWeek(num(r['dayOfWeek']));
    if (!byHours.get(key)!.days.includes(d)) byHours.get(key)!.days.push(d);
  }
  return [...byHours.values()]
    .map((p) => ({ ...p, days: p.days.sort((a, b) => a - b) }))
    .sort((a, b) => Math.min(...a.days) - Math.min(...b.days));
}

export function periodRows(p: DeliveryPeriod): Json[] {
  return [...p.days].sort((a, b) => a - b).map((d) => ({ dayOfWeek: toDayOfWeek(d), opens: p.from, closes: p.to }));
}

/** Closes after midnight («بيقفل بعد نص الليل»). */
export const pastMidnight = (p: DeliveryPeriod): boolean => (minutesOf(p.to) ?? 0) <= (minutesOf(p.from) ?? 0);

/** The pause choices of «وقّف الطلبات مؤقتًا». */
export type PauseFor = '30m' | '1h' | '2h' | 'tomorrow' | 'manual';
export const PAUSE_MINUTES: Record<PauseFor, number | null> = { '30m': 30, '1h': 60, '2h': 120, tomorrow: null, manual: null };

/** BranchDeliverySettingsDto. */
export interface DeliverySettings {
  acceptingOrders: boolean;
  pausedUntil: string | null;
  pausedManually: boolean;
  minDelivery: number;
  minPickup: number;
  freeDelivery: boolean;
  freeFrom: number | null;
  freeAllAreas: boolean;
  freeAreas: string[];
  periods: DeliveryPeriod[];
  /** The branch's delivery areas, for «في المناطق». */
  areaNames: string[];
  /** «وقت إضافي تحسبًا للتأخير» (10 Dec 2026); null = the server's default (10 minutes or half the drive). */
  extraMinutes: number | null;
  menuConfirmedAt: string | null;
}

export function toSettings(j: Json): DeliverySettings {
  const hours: Json[] = Array.isArray(j['deliveryHours']) ? j['deliveryHours'] : [];
  const paused = 'isPaused' in j ? bool(j['isPaused']) : !bool(j['acceptingOrders'], true);
  const freeAbove = 'freeDeliveryAbove' in j ? numOrNull(j['freeDeliveryAbove']) : numOrNull(j['freeDeliveryFrom']);
  return {
    acceptingOrders: !paused,
    pausedUntil: strOrNull(j['pausedUntil']),
    pausedManually: bool(j['pausedManually']) || (paused && !j['pausedUntil']),
    minDelivery: num(j['minOrderDelivery']),
    minPickup: num(j['minOrderPickup']),
    freeDelivery: 'freeDeliveryAbove' in j ? (freeAbove ?? 0) > 0 : bool(j['freeDeliveryEnabled']),
    freeFrom: freeAbove,
    freeAllAreas: j['freeDeliveryAreas'] == null,
    freeAreas: strings(j['freeDeliveryAreas']),
    periods: hours.some((h) => h && 'dayOfWeek' in h)
      ? periodsFromRows(hours)
      : hours.map((h) => ({ days: Array.isArray(h['days']) ? h['days'].map((d: unknown) => num(d)) : [], from: hhmm(h['from'], '12:00'), to: hhmm(h['to'], '00:00') })),
    areaNames: strings(j['areaNames']),
    extraMinutes: numOrNull(j['deliveryExtraMinutes']),
    menuConfirmedAt: strOrNull(j['menuConfirmedAt'])
  };
}

/** The PUT body: the server's keys (0 or null money = none; deliveryHours [] = delivers whenever it is open). */
export function settingsJson(s: DeliverySettings): Json {
  return {
    minOrderDelivery: s.minDelivery,
    minOrderPickup: s.minPickup,
    freeDeliveryAbove: s.freeDelivery ? s.freeFrom : null,
    freeDeliveryAreas: !s.freeDelivery || s.freeAllAreas ? null : [...s.freeAreas].sort(),
    deliveryHours: s.periods.flatMap(periodRows),
    deliveryExtraMinutes: s.extraMinutes ?? -1 // -1 = back to the default
  };
}

// ---------------- the shift's menu check ----------------

export interface ShiftDish {
  id: number;
  name: string;
  section: string;
  available: boolean;
  /** «خلص · لحد الصبح». */
  outUntilMorning: boolean;
}

export interface BranchShift {
  branchName: string;
  staffName: string;
  staffRole: string;
  confirmedAt: string | null;
  shiftEnds: string;
  dishes: ShiftDish[];
  /** Yesterday's «طلع خلصان» after the menu was confirmed: {dish, ticketCode, confirmedAt, timesThisWeek, directPayOn}. */
  incident: Json | null;
}

export function toShift(j: Json): BranchShift {
  return {
    branchName: str(j['branchName']),
    staffName: str(j['staffName']),
    staffRole: str(j['staffRole']),
    confirmedAt: strOrNull(j['confirmedAt']),
    shiftEnds: str(j['shiftEndsAt']),
    dishes: list(j['dishes'], (d) => ({ id: num(d['id']), name: str(d['name']), section: str(d['section']), available: bool(d['available'], true), outUntilMorning: bool(d['outUntilMorning']) })),
    incident: j['lastIncident'] && typeof j['lastIncident'] === 'object' ? j['lastIncident'] : null
  };
}

// ---------------- orders ----------------

/** The states of a delivery or pickup order, in the branch's words. */
export type OrderStatus = 'New' | 'MissingItem' | 'Preparing' | 'Ready' | 'WithCourier' | 'Completed' | 'Cancelled' | 'NoShow' | 'Refunded';
export const ORDER_STATUSES: OrderStatus[] = ['New', 'MissingItem', 'Preparing', 'Ready', 'WithCourier', 'Completed', 'Cancelled', 'NoShow', 'Refunded'];
const statusOf = (v: unknown): OrderStatus => (ORDER_STATUSES.includes(v as OrderStatus) ? (v as OrderStatus) : 'New');

/** One dish of an order. */
export interface OrderLine {
  id: number;
  name: string;
  quantity: number;
  price: number;
  /** The branch marked it «مش موجود» (or the customer took the order without it). */
  missing: boolean;
  /** The customer's substitute for a missing dish («البديل»). */
  isSubstitute: boolean;
  substituteFor: number | null;
}

function toLine(j: Json): OrderLine {
  const s = strOrNull(j['status'])?.toLowerCase();
  return {
    id: numOrNull(j['lineId']) ?? num(j['id']),
    name: str(j['name']),
    quantity: num(j['quantity'], 1),
    price: numOrNull(j['unitPrice']) ?? num(j['price']),
    missing: s === 'missing' || s === 'removed' || bool(j['missing']),
    isSubstitute: s === 'substitute' || bool(j['isSubstitute']),
    substituteFor: numOrNull(j['substituteForLineId'])
  };
}

/** A delivery or pickup order (the server's StaffOrderDto), with the app's getters worked out once. */
export interface DeliveryOrder {
  raw: Json;
  id: number;
  code: string;
  orderNumber: string;
  status: OrderStatus;
  /** The server's stage (awaitingPayment, preparing, ready, onTheWay, delivered, pickedUp, cancelled, noShow). */
  stage: string;
  isPickup: boolean;
  restaurantId: number;
  restaurantName: string;
  branchId: number;
  branchName: string;
  customerName: string;
  customerPhone: string;
  customerPhone2: string | null;
  address: string;
  landmark: string;
  area: string;
  distanceKm: number | null;
  latitude: number | null;
  longitude: number | null;
  note: string | null;
  lines: OrderLine[];
  /** What is collected (food + delivery), now and before a missing dish or a substitute changed it. */
  cash: number;
  cashBefore: number | null;
  foodTotal: number;
  deliveryFee: number;
  paidOnline: number;
  currency: string | null;
  createdAt: string | null;
  /** Pickup: the time the customer comes (null = as soon as it's ready). */
  pickupAt: string | null;
  /** The time the customer picked, for a delivery or a pickup (28 Dec 2026); null = as soon as possible. */
  wantedAt: string | null;
  /** A delivery with no picked time: the window the customer was told. */
  expectedFrom: string | null;
  expectedTo: string | null;
  courierName: string | null;
  etaMinutes: number | null;
  metersLeft: number | null;
  statusNote: string | null;
  problemNote: string | null;
  /** The delivery time passed and nobody pressed «تم التسليم»: the server marked it delivered (10 Dec 2026). */
  deliveredAutomatically: boolean;
  late: boolean;
  /** The customer picked a substitute the branch hasn't seen yet («تمام، هحضّره»). */
  swapPending: boolean;
  couriersCount: number;
  cancelledBy: string | null;
  cancelReason: string | null;
  readyAt: string | null;
  pickedUpAt: string | null;
  deliveredAt: string | null;
  missingDecision: string | null;
  /** The customer can still answer the missing-dish question. */
  missingOpen: boolean;
  rating: number | null;
  ratingNote: string | null;
}

function stageStatus(j: Json): OrderStatus {
  const missing = j['missing'] && typeof j['missing'] === 'object' ? (j['missing'] as Json) : null;
  const decision = missing ? strOrNull(missing['decision']) : null;
  switch (str(j['stage'])) {
    case 'awaitingPayment':
      return 'New';
    case 'preparing':
      if (j['readyAt']) return 'Ready';
      if (missing && decision == null && bool(missing['canDecide'])) return 'MissingItem';
      if ('branchSeenAt' in j && j['branchSeenAt'] == null) return 'New';
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'noShow':
      return 'NoShow';
    case 'onTheWay':
      return 'WithCourier';
    case 'delivered':
    case 'pickedUp':
      return 'Completed';
    case 'cancelled':
      return 'Cancelled';
    default:
      return statusOf(j['status']);
  }
}

export function toOrder(j: Json): DeliveryOrder {
  const isPickup = str(j['kind']).toLowerCase() === 'pickup';
  const pickupAt = 'pickupAsap' in j ? (bool(j['pickupAsap']) ? null : strOrNull(j['reservedFor'])) : strOrNull(j['pickupAt']);
  const missing = j['missing'] && typeof j['missing'] === 'object' ? (j['missing'] as Json) : null;
  const decision = missing ? strOrNull(missing['decision']) : null;
  const lines = 'items' in j ? list(j['items'], toLine) : list(j['lines'], toLine);
  return {
    raw: j,
    id: numOrNull(j['bookingId']) ?? num(j['id']),
    code: str(j['ticketCode']),
    orderNumber: str(j['orderNumber']),
    status: 'stage' in j ? stageStatus(j) : statusOf(j['status']),
    stage: str(j['stage']),
    isPickup,
    restaurantId: num(j['restaurantId']),
    restaurantName: str(j['restaurantName']),
    branchId: num(j['branchId']),
    branchName: str(j['branchName']),
    customerName: str(j['customerName']),
    customerPhone: strOrNull(j['contactPhone']) ?? str(j['customerPhone']),
    customerPhone2: strOrNull(j['extraPhone']) ?? strOrNull(j['customerPhone2']),
    address: strOrNull(j['deliveryAddress']) ?? str(j['address']),
    landmark: strOrNull(j['deliveryNotes']) ?? str(j['landmark']),
    area: strOrNull(j['deliveryArea']) ?? str(j['area']),
    distanceKm: numOrNull(j['distanceKm']),
    latitude: numOrNull(j['deliveryLat']) ?? numOrNull(j['latitude']),
    longitude: numOrNull(j['deliveryLng']) ?? numOrNull(j['longitude']),
    note: strOrNull(j['notes']) ?? strOrNull(j['note']),
    lines,
    cash: numOrNull(j['cashDue']) ?? num(j['cashTotal']),
    cashBefore: numOrNull(j['cashTotalBefore']),
    foodTotal: num(j['foodTotal']),
    deliveryFee: num(j['deliveryFee']),
    paidOnline: num(j['paidOnline']),
    currency: strOrNull(j['currency']),
    createdAt: strOrNull(j['createdAt']),
    pickupAt,
    wantedAt: strOrNull(j['wantedAt']) ?? (isPickup ? pickupAt : null),
    expectedFrom: strOrNull(j['expectedFrom']),
    expectedTo: strOrNull(j['expectedTo']),
    courierName: strOrNull(j['courierName']),
    etaMinutes: numOrNull(j['etaMinutes']),
    metersLeft: numOrNull(j['metersLeft']),
    statusNote: strOrNull(j['statusNote']),
    problemNote: strOrNull(j['problemNote']),
    deliveredAutomatically: bool(j['deliveredAutomatically']),
    late: bool(j['late']),
    swapPending: 'substituteSeenAt' in j ? decision === 'swap' && j['substituteSeenAt'] == null : bool(j['swapPending']),
    couriersCount: num(j['branchCouriers']),
    cancelledBy: strOrNull(j['cancelledBy']),
    cancelReason: strOrNull(j['cancelReason']),
    readyAt: strOrNull(j['readyAt']),
    pickedUpAt: strOrNull(j['pickedUpAt']),
    deliveredAt: strOrNull(j['deliveredAt']),
    missingDecision: decision,
    missingOpen: !!missing && decision == null && bool(missing['canDecide']),
    rating: numOrNull(j['rating']),
    ratingNote: strOrNull(j['ratingNote'])
  };
}

/** The dishes that count (not missing). */
export const itemsCount = (o: DeliveryOrder): number => o.lines.filter((x) => !x.missing).length;

/** What the orders list asks (OrdersVendor / OrdersAdmin and «فلاتر»). */
export interface OrdersQuery {
  /** null = every restaurant (the Trips team's «طلبات المطاعم»). */
  restaurantId: number | null;
  branchId: number | null;
  search: string;
  /** Empty = all; else 'Delivery' / 'Pickup'. */
  kinds: string[];
  statuses: OrderStatus[];
  cancelledBy: string[];
  cancelReasons: string[];
  /** 'today', 'yesterday', '7d', 'month'. */
  date: string;
  courier: string | null;
  tripsFee: string | null;
  /** «التقييم» (20 Dec 2026): null = all, 'rated' = the orders the customer rated, 'low' = rated under 3 stars. */
  rating?: OrderRatingFilter | null;
}

export type OrderRatingFilter = 'rated' | 'low';

export function ordersQuery(p: Partial<OrdersQuery> = {}): OrdersQuery {
  return { restaurantId: null, branchId: null, search: '', kinds: [], statuses: [], cancelledBy: [], cancelReasons: [], date: 'today', courier: null, tripsFee: null, rating: null, ...p };
}

/** The server's rated / maxStars of the «التقييم» filter: «اتقيّمت» rated=true, «الأقل من 3 نجوم» rated=true&maxStars=2. */
export function ratingParams(r: OrderRatingFilter | null | undefined): { rated: boolean | null; maxStars: number | null } {
  return { rated: r ? true : null, maxStars: r === 'low' ? 2 : null };
}

/** How many filters are on, for «فلاتر 2». */
export function activeFilters(q: OrdersQuery, admin: boolean): number {
  return (
    (q.branchId != null ? 1 : 0) +
    (q.date !== 'today' ? 1 : 0) +
    (q.statuses.length > 1 ? 1 : 0) +
    (q.cancelledBy.length ? 1 : 0) +
    (q.cancelReasons.length ? 1 : 0) +
    (q.courier != null ? 1 : 0) +
    (q.tripsFee != null ? 1 : 0) +
    (q.rating ? 1 : 0) +
    (admin && q.restaurantId != null ? 1 : 0)
  );
}

/** «النهارده / امبارح / آخر 7 أيام / الشهر ده» as the server's from/to days (both included). */
export function dateRange(date: string, now = new Date()): { from: string; to: string } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = 24 * 3600 * 1000;
  const from =
    date === 'yesterday' ? new Date(today.getTime() - day) : date === '7d' ? new Date(today.getTime() - 6 * day) : date === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : today;
  return { from: apiDate(from), to: apiDate(date === 'yesterday' ? from : today) };
}

/** A page of orders with the count of every state («الكل 124 · جديدة 4 …»). */
export interface OrdersPage {
  items: DeliveryOrder[];
  total: number;
  counts: Partial<Record<OrderStatus, number>>;
  couriers: string[];
  restaurants: { id: number; name: string }[];
}

// ---------------- staff, the log, the Trips team's times ----------------

export type StaffRole = 'Manager' | 'Cashier' | 'Courier';
export const STAFF_ROLES: StaffRole[] = ['Manager', 'Cashier', 'Courier'];

export interface StaffMember {
  id: number;
  name: string;
  phone: string;
  branchId: number;
  branchName: string;
  role: StaffRole;
  isActive: boolean;
  username: string | null;
  lastLoginAt: string | null;
}

export function toStaff(j: Json): StaffMember {
  const role = str(j['role']);
  return {
    id: num(j['id']),
    name: str(j['name']),
    phone: str(j['phone']),
    branchId: num(j['branchId']),
    branchName: str(j['branchName']),
    role: (STAFF_ROLES as string[]).includes(role) ? (role as StaffRole) : 'Cashier',
    isActive: bool(j['isActive'], true),
    username: strOrNull(j['username']),
    lastLoginAt: strOrNull(j['lastLoginAt'])
  };
}

/** What a new staff member's account comes with (the password is shown once). */
export interface NewStaff {
  member: StaffMember;
  username: string;
  password: string;
}

/** One line of «سجل التعديلات» (who changed what, the Trips team's changes too). */
export interface AuditEntry {
  who: string;
  role: string;
  text: string;
  at: string | null;
  byTrips: boolean;
  branchId: number | null;
}

/**
 * The Trips team's two times: minutes from payment until a paid order its branch didn't open alerts the Trips team,
 * and minutes a ready pickup order waits before it reads «العميل ما استلمش». 0 = off.
 */
export interface DeliveryRules {
  lateStartMinutes: number;
  noShowMinutes: number;
}

/**
 * The code on a restaurant ticket, as the cashier types it (10 Dec 2026, Partners `restaurantTicketCode`):
 * 6 random digits like 482071 (Arabic digits, spaces and a «TR-» prefix are fine), or an older «TR-» code
 * of 8 characters. Null when it is neither. The order number shown everywhere is this code, never orderNumber.
 */
export function restaurantTicketCode(raw: string): string | null {
  const c = String(raw ?? '')
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .trim()
    .replace(/[\s-]/g, '')
    .toUpperCase();
  const six = /^(?:TR)?(\d{6})$/.exec(c);
  if (six) return six[1];
  const old = /^(?:TR)?([A-Z0-9]{8})$/.exec(c);
  return old ? `TR-${old[1]}` : null;
}

// ---------------- the calls ----------------

/**
 * The calls on the server (StaffRestaurantDeliveryController). The backend scopes them by the token: a vendor to its
 * company, the Trips team to the market of the switch.
 */
@Injectable({ providedIn: 'root' })
export class DeliveryApi {
  private readonly http = inject(StaffHttp);
  private readonly restaurants = inject(RestaurantsApi);
  private readonly base = '/api/staff/restaurants';
  private readonly names = new Map<number, Observable<StaffRestaurant | null>>();

  /** The restaurant (for its name on every screen), asked once per restaurant. */
  restaurant(id: number): Observable<StaffRestaurant | null> {
    if (!this.names.has(id)) {
      this.names.set(
        id,
        this.restaurants.get(id).pipe(
          catchError(() => of(null)),
          shareReplay(1)
        )
      );
    }
    return this.names.get(id)!;
  }

  // Branches and their accounts (ك١–ك٥)
  branches(rid: number): Observable<Branch[]> {
    return this.http.get<Json[]>(`${this.base}/${rid}/branches`).pipe(map((d) => list(d, toBranch)));
  }

  addBranch(rid: number, b: BranchInput): Observable<Branch> {
    return this.http.postEn<Json>(`${this.base}/${rid}/branches`, branchInputJson(b)).pipe(map(toBranch));
  }

  /** «مكان الفرع وعنوانه»: the area and address customers see, and the pin the delivery time counts from. */
  setBranchPlace(rid: number, bid: number, p: { area: string; address: string; lat?: number | null; lng?: number | null }): Observable<Branch> {
    const body: Json = { area: p.area, address: p.address };
    if (p.lat != null && p.lng != null) {
      body['latitude'] = p.lat;
      body['longitude'] = p.lng;
    }
    return this.http.putEn<Json>(`${this.base}/${rid}/branches/${bid}/place`, body).pipe(map(toBranch));
  }

  /** Makes accounts for branches that have none (empty: all) → usernames and passwords, shown once. */
  createAccounts(rid: number, branchIds: number[]): Observable<BranchAccount[]> {
    return this.http.post<Json[]>(`${this.base}/${rid}/branches/accounts`, { branchIds }).pipe(map((d) => list(d, toAccount)));
  }

  readSheet(rid: number, file: File): Observable<BranchSheet> {
    const fd = new FormData();
    fd.append('file', file, file.name);
    return this.http.form<Json>('POST', `${this.base}/${rid}/branches/import`, fd).pipe(map(toSheet));
  }

  applySheet(rid: number, token: string): Observable<{ branches: Branch[]; accounts: BranchAccount[] }> {
    return this.http
      .post<Json>(`${this.base}/${rid}/branches/import/${encodeURIComponent(token)}/apply`)
      .pipe(map((d) => ({ branches: list(d?.['branches'], toBranch), accounts: list(d?.['accounts'], toAccount) })));
  }

  sheetTemplate(rid: number): Observable<Blob> {
    return this.http.blob(`${this.base}/${rid}/branches/template`);
  }

  accountsSheet(rid: number, newPasswords: boolean): Observable<Blob> {
    return this.http.postBlob(`${this.base}/${rid}/branches/accounts/export`, { newPasswords });
  }

  setAccountActive(rid: number, bid: number, isActive: boolean): Observable<unknown> {
    return this.http.put(`${this.base}/${rid}/branches/${bid}/account`, { isActive });
  }

  newPassword(rid: number, bid: number): Observable<BranchAccount> {
    return this.http.post<Json>(`${this.base}/${rid}/branches/${bid}/account/password`).pipe(map(toAccount));
  }

  // Where a branch delivers and its settings
  delivery(rid: number, bid: number): Observable<BranchDelivery> {
    return this.http.get<Json>(`${this.base}/${rid}/branches/${bid}/delivery`).pipe(map((d) => toDelivery(d ?? {})));
  }

  saveDelivery(rid: number, bid: number, d: BranchDelivery): Observable<BranchDelivery> {
    return this.http.putEn<Json>(`${this.base}/${rid}/branches/${bid}/delivery`, deliveryJson(d)).pipe(map((x) => toDelivery(x ?? {})));
  }

  copyDeliveryToAll(rid: number, bid: number): Observable<number> {
    return this.http.post<Json>(`${this.base}/${rid}/branches/${bid}/delivery/copy`).pipe(map((d) => num(d?.['branches'])));
  }

  searchAreas(q: string, market: BranchMarket): Observable<AreaFound[]> {
    return this.http
      .get<Json[]>(`${this.base}/areas`, { q, market })
      .pipe(map((d) => list(d, (a) => ({ name: str(a['name']), city: str(a['city']), polygon: polygonOf(a['polygon']) }))));
  }

  settings(rid: number, bid: number): Observable<DeliverySettings> {
    return this.http.get<Json>(`${this.base}/${rid}/branches/${bid}/delivery-settings`).pipe(map((d) => toSettings(d ?? {})));
  }

  saveSettings(rid: number, bid: number, s: DeliverySettings): Observable<DeliverySettings> {
    return this.http.putEn<Json>(`${this.base}/${rid}/branches/${bid}/delivery-settings`, settingsJson(s)).pipe(map((d) => toSettings(d ?? {})));
  }

  /** {minutes: 30|60|120|null, untilTomorrow}; «لحد ما أرجّعها» is untilResumed. */
  pause(rid: number, bid: number, p: PauseFor): Observable<DeliverySettings> {
    const body: Json = { minutes: PAUSE_MINUTES[p], untilTomorrow: p === 'tomorrow' || p === 'manual' };
    if (p === 'manual') body['untilResumed'] = true;
    return this.http.post<Json>(`${this.base}/${rid}/branches/${bid}/pause`, body).pipe(map((d) => toSettings(d ?? {})));
  }

  resume(rid: number, bid: number): Observable<DeliverySettings> {
    return this.http.post<Json>(`${this.base}/${rid}/branches/${bid}/pause`, { minutes: null, untilTomorrow: false }).pipe(map((d) => toSettings(d ?? {})));
  }

  copySettingsToAll(rid: number, bid: number): Observable<number> {
    return this.http.post<Json>(`${this.base}/${rid}/branches/${bid}/settings/copy`).pipe(map((d) => num(d?.['branches'])));
  }

  // The shift's menu check
  shift(rid: number, bid: number): Observable<BranchShift> {
    return this.http.get<Json>(`${this.base}/${rid}/branches/${bid}/shift`).pipe(map((d) => toShift(d ?? {})));
  }

  setDishAvailable(rid: number, bid: number, dishId: number, available: boolean): Observable<unknown> {
    return this.http.put(`${this.base}/${rid}/branches/${bid}/menu/${dishId}/availability`, { available });
  }

  confirmShift(rid: number, bid: number): Observable<unknown> {
    return this.http.post(`${this.base}/${rid}/branches/${bid}/menu-confirmed`);
  }

  // Orders
  /**
   * GET staff/restaurants/{id}/orders (a plain list) or, for every restaurant, staff/restaurants/orders
   * ({items, total, restaurants, couriers}). The state tabs and their counts are worked out here, so every tab shows
   * its count whichever one is open.
   */
  orders(q: OrdersQuery): Observable<OrdersPage> {
    const range = dateRange(q.date);
    const query = {
      branchId: q.branchId,
      kind: q.kinds.length === 1 ? q.kinds[0].toLowerCase() : null,
      q: q.search.trim() || null,
      from: range.from,
      to: range.to,
      cancelledBy: q.cancelledBy.length ? q.cancelledBy : null,
      cancelReason: q.cancelReasons.length ? q.cancelReasons : null,
      courier: q.courier,
      tripsFee: q.tripsFee,
      ...ratingParams(q.rating)
    };
    const path = q.restaurantId == null ? `${this.base}/orders` : `${this.base}/${q.restaurantId}/orders`;
    return this.http.get<any>(path, query).pipe(
      map((d) => {
        const page: Json = d && !Array.isArray(d) && typeof d === 'object' ? d : {};
        const all = list(Array.isArray(d) ? d : page['items'], toOrder);
        const counts: Partial<Record<OrderStatus, number>> = {};
        for (const o of all) counts[o.status] = (counts[o.status] ?? 0) + 1;
        return {
          items: all.filter((o) => !q.statuses.length || q.statuses.includes(o.status)),
          total: all.length,
          counts,
          couriers: strings(page['couriers']),
          restaurants: list(page['restaurants'], (r) => ({ id: num(r['id']), name: str(r['name']) }))
        };
      })
    );
  }

  order(id: number): Observable<DeliveryOrder> {
    return this.http.get<Json>(`${this.base}/orders/${id}`).pipe(map(toOrder));
  }

  private act(id: number, action: string, body: unknown = {}): Observable<DeliveryOrder> {
    return this.http.post<Json>(`${this.base}/orders/${id}/${action}`, body).pipe(map(toOrder));
  }

  /** «قبول»: marks the dishes the branch hasn't got, then that the branch opened it (a 404 on seen is ignored). */
  accept(id: number, missing: number[] = []): Observable<DeliveryOrder> {
    const marked$ = missing.length ? this.markMissing(id, missing) : of(null);
    return marked$.pipe(
      switchMap((marked) =>
        this.act(id, 'seen').pipe(
          catchError((e) => (e instanceof ApiError && e.status === 404 ? (marked ? of(marked) : this.order(id)) : throwError(() => e)))
        )
      )
    );
  }

  reject(id: number, reason: string): Observable<DeliveryOrder> {
    return this.act(id, 'cancel', { reason });
  }

  markMissing(id: number, lineIds: number[]): Observable<DeliveryOrder> {
    return this.act(id, 'missing', { lineIds });
  }

  ready(id: number): Observable<DeliveryOrder> {
    return this.act(id, 'ready');
  }

  /** A pickup order needs the code on the customer's ticket (see restaurantTicketCode) (422 TICKET_CODE_WRONG on «code»); a courier sends none. */
  pickedUp(id: number, code?: string | null): Observable<DeliveryOrder> {
    return this.act(id, 'picked-up', code == null ? {} : { code: code.trim() });
  }

  ackSwap(id: number): Observable<DeliveryOrder> {
    return this.act(id, 'substitute-seen');
  }

  delivered(id: number): Observable<DeliveryOrder> {
    return this.act(id, 'delivered');
  }

  reportProblem(id: number, text: string): Observable<unknown> {
    return this.http.post(`${this.base}/orders/${id}/problem`, { text });
  }

  // The Trips team's times
  rules(): Observable<DeliveryRules> {
    return this.http
      .get<Json>(`${this.base}/delivery-rules`)
      .pipe(map((d) => ({ lateStartMinutes: num(d?.['lateStartMinutes']), noShowMinutes: num(d?.['noShowMinutes']) })));
  }

  saveRules(r: DeliveryRules): Observable<DeliveryRules> {
    return this.http
      .put<Json>(`${this.base}/delivery-rules`, r)
      .pipe(map((d) => ({ lateStartMinutes: num(d?.['lateStartMinutes']), noShowMinutes: num(d?.['noShowMinutes']) })));
  }

  // Staff and the log
  staff(rid: number): Observable<StaffMember[]> {
    return this.http.get<Json[]>(`${this.base}/${rid}/staff`).pipe(map((d) => list(d, toStaff)));
  }

  addStaff(rid: number, s: { name: string; phone: string; branchId: number; role: StaffRole }): Observable<NewStaff> {
    return this.http
      .post<Json>(`${this.base}/${rid}/staff`, { name: s.name.trim(), phone: s.phone.trim(), branchId: s.branchId, role: s.role })
      .pipe(map((d) => ({ member: toStaff(d?.['member'] ?? {}), username: str(d?.['username']), password: str(d?.['password']) })));
  }

  setStaffActive(rid: number, sid: number, isActive: boolean): Observable<StaffMember> {
    return this.http.put<Json>(`${this.base}/${rid}/staff/${sid}`, { isActive }).pipe(map((d) => toStaff(d ?? {})));
  }

  audit(rid: number, branchId?: number | null): Observable<AuditEntry[]> {
    return this.http.get<Json[]>(`${this.base}/${rid}/audit`, { branchId: branchId ?? null }).pipe(
      map((d) =>
        list(d, (e) => ({ who: str(e['who']), role: str(e['role']), text: str(e['text']), at: strOrNull(e['at']), byTrips: bool(e['byTrips']), branchId: numOrNull(e['branchId']) }))
      )
    );
  }
}
