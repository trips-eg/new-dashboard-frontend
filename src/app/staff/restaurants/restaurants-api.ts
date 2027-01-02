import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { StaffHttp } from '../core/staff-http';

/** StaffRestaurantDto (GET api/staff/restaurants, …/{id}): the fields the dashboard shows. */
export interface StaffRestaurant {
  id: number;
  companyId: number;
  companyName: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  cuisines: string[];
  area: string;
  city?: string | null;
  address?: string | null;
  phone?: string | null;
  isPublished: boolean;
  isBlocked: boolean;
  /** Published, not blocked, its company on: customers see it. */
  isVisible: boolean;
  acceptsDineIn: boolean;
  deliveryEnabled: boolean;
  featuredUntil?: string | null;
  /** The restaurant's own Trips fee (11 Dec 2026): null = the finance settings' general restaurant fee. */
  tripsFeeType?: string | null;
  tripsFeeValue?: number | null;
  maxDiscountPercent: number;
  dishesCount: number;
  hiddenDishesCount: number;
  /** The customers' average rating of its orders and how many rated (20 Dec 2026). */
  rating?: number;
  ratingCount?: number;
  openingHours?: { dayOfWeek: number; opens: string; closes: string }[];
  menu?: {
    id: number;
    section?: string | null;
    name: string;
    description?: string | null;
    imageUrl?: string | null;
    /** The dish cut out of its photo, as the app shows it on a coloured circle; null: the app shows the photo whole. */
    imageCutoutUrl?: string | null;
    /** How the app shows the photo (19 Dec 2026): auto (Trips decides), cutout or whole. */
    photoStyle?: string;
    /** A Trips picture of a dish like this one (31 Dec 2026), shown with «صورة تقريبية» while the dish has none of its own. */
    samplePhotoUrl?: string | null;
    priceBefore: number;
    price: number;
    discountPercent: number;
    isAvailable: boolean;
    isDraft?: boolean;
    sortOrder?: number;
    /** The dish's own Trips fee (17 Dec 2026): null = its section's / the restaurant's; fixed = per piece. */
    tripsFeeType?: string | null;
    tripsFeeValue?: number | null;
  }[];
  deliveryZones?: { id?: number | null; area: string; fee: number; etaMinMinutes: number; etaMaxMinutes: number; isActive: boolean }[];
  // ---- the rest of StaffRestaurantDto, for the form and the managing (6 Dec 2026) ----
  latitude?: number | null;
  longitude?: number | null;
  slotMinutes?: number;
  seatsPerSlot?: number;
  maxPartySize?: number;
  bookingDaysAhead?: number;
  minNoticeMinutes?: number;
  ticketValidBeforeMinutes?: number;
  ticketValidAfterMinutes?: number;
  hasCommissionDeal?: boolean;
  minimumDiscountPercent?: number;
  discountAdvice?: number[];
  sectionDiscounts?: RestaurantSectionDiscount[];
  /** Each menu section's icon in the customer app (19 Dec 2026): chosen (isSet) or guessed from its name. */
  sectionIcons?: { section: string; icon: string; isSet: boolean; dishes: number }[];
  /** Sections with their own Trips fee (17 Dec 2026); fixed = per piece. */
  sectionTripsFees?: { section: string; type: string; value: number }[];
  /** Commercial register pages kept for the restaurant's company. */
  commercialDocuments?: number;
  /** Photos of the place, in order. */
  images?: { id: number; url: string }[];
}

export type RestaurantDish = NonNullable<StaffRestaurant['menu']>[number];
export type RestaurantZone = NonNullable<StaffRestaurant['deliveryZones']>[number];
export interface RestaurantHour {
  dayOfWeek: number;
  opens: string;
  closes: string;
}

/**
 * The icons a menu section can show in the customer app (19 Dec 2026, the owner: «خلي الايقون اللي جنب القسم الفيندور
 * والادمن يقدروا يعدلوها»). The keys are the server's (RestaurantSectionIcons.Catalogue), in its order; the Tabler icon
 * stands in for the app's.
 */
export const SECTION_ICONS: { key: string; icon: string; ar: string; en: string }[] = [
  { key: 'breakfast', icon: 'ti-egg-fried', ar: 'فطار', en: 'Breakfast' },
  { key: 'grill', icon: 'ti-grill', ar: 'مشويات', en: 'Grills' },
  { key: 'kebab', icon: 'ti-meat', ar: 'كباب وكفتة', en: 'Kebab' },
  { key: 'package', icon: 'ti-gift', ar: 'باكدجات وعروض', en: 'Packages' },
  { key: 'oven', icon: 'ti-bread', ar: 'فرن ومخبوزات', en: 'Oven & bakery' },
  { key: 'tagine', icon: 'ti-bowl-spoon', ar: 'طواجن', en: 'Tagines' },
  { key: 'soup', icon: 'ti-soup', ar: 'شوربة', en: 'Soups' },
  { key: 'rice', icon: 'ti-bowl', ar: 'أرز', en: 'Rice' },
  { key: 'pasta', icon: 'ti-bowl-chopsticks', ar: 'مكرونة', en: 'Pasta' },
  { key: 'sandwich', icon: 'ti-baguette', ar: 'ساندويتشات', en: 'Sandwiches' },
  { key: 'pizza', icon: 'ti-pizza', ar: 'بيتزا', en: 'Pizza' },
  { key: 'fastfood', icon: 'ti-burger', ar: 'وجبات سريعة', en: 'Fast food' },
  { key: 'fish', icon: 'ti-fish', ar: 'أسماك', en: 'Seafood' },
  { key: 'salad', icon: 'ti-salad', ar: 'سلطات', en: 'Salads' },
  { key: 'sides', icon: 'ti-carrot', ar: 'أطباق جانبية', en: 'Sides' },
  { key: 'dessert', icon: 'ti-cake', ar: 'حلويات', en: 'Desserts' },
  { key: 'icecream', icon: 'ti-ice-cream', ar: 'آيس كريم', en: 'Ice cream' },
  { key: 'drinks', icon: 'ti-glass-full', ar: 'مشروبات', en: 'Drinks' },
  { key: 'coffee', icon: 'ti-coffee', ar: 'قهوة وشاي', en: 'Coffee & tea' },
  { key: 'kids', icon: 'ti-mood-kid', ar: 'أطفال', en: 'Kids' },
  { key: 'special', icon: 'ti-flame', ar: 'أصناف خاصة', en: 'Specials' },
  { key: 'dish', icon: 'ti-tools-kitchen-2', ar: 'أطباق', en: 'Dishes' }
];

/** The section's icon key as the server matches sections (trimmed, any case); «dish» from an older server. */
export function sectionIconOf(r: StaffRestaurant | null, section: string): { icon: string; isSet: boolean } {
  const key = section.trim().toLowerCase();
  const s = r?.sectionIcons?.find((x) => x.section.trim().toLowerCase() === key);
  return { icon: s?.icon || 'dish', isSet: !!s?.isSet };
}

/** One menu section and its «خصم القسم» (StaffSectionDiscountDto). */
export interface RestaurantSectionDiscount {
  section: string;
  dishes: number;
  drafts: number;
  discountPercent?: number | null;
}

/** StaffRestaurantRequest: the PUT replaces every field, so an edit sends the restaurant as it is with its changes. */
export interface RestaurantRequest {
  companyId?: number | null;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  coverImageUrl?: string | null;
  cuisines: string[];
  area: string;
  city?: string | null;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  phone?: string | null;
  acceptsDineIn: boolean;
  slotMinutes?: number | null;
  seatsPerSlot?: number | null;
  maxPartySize?: number | null;
  bookingDaysAhead?: number | null;
  minNoticeMinutes?: number | null;
  ticketValidBeforeMinutes?: number | null;
  ticketValidAfterMinutes?: number | null;
}

/** StaffMenuItemRequest. */
export interface DishRequest {
  section?: string | null;
  name: string;
  description?: string | null;
  imageUrl?: string | null;
  priceBefore: number;
  price: number;
  isAvailable: boolean;
  sortOrder: number;
}

/** StaffRestaurantReservationDto: a booking or delivery order of one day. */
export interface RestaurantReservation {
  bookingId: number;
  bookingReference: string;
  ticketCode: string;
  /** awaitingPayment / confirmed / redeemed / cancelled / expired */
  state: string;
  /** dineIn / delivery */
  kind: string;
  paymentMode: string;
  reservedFor: string;
  anyTime?: boolean;
  partySize: number;
  customerName: string;
  customerPhone?: string | null;
  items?: { menuItemId: number; name: string; quantity: number; lineTotal: number }[];
  foodTotal: number;
  restaurantCouponDiscount?: number;
  collectAtRestaurant: number;
  deliveryFee?: number;
  deliveryArea?: string | null;
  deliveryAddress?: string | null;
  notes?: string | null;
  redeemedAt?: string | null;
}

/** MenuImportDraftDto: what the server read from the menu's PDF or photos (nothing saved yet). */
export interface MenuDraft {
  source: string;
  pages: number;
  sections: { name: string; discountPercent?: number | null; dishes: { name: string; description?: string | null; priceBefore?: number | null; needsReview?: boolean; alreadyInMenu?: boolean; note?: string | null; imageUrl?: string | null }[] }[];
  currency?: string | null;
  dishes: number;
  needsReview: number;
  minimumDiscountPercent: number;
  discountAdvice: number[];
  warnings: string[];
}

/** RestaurantReportDto («تقرير المطاعم», 20 Dec 2026). */
export interface RestaurantReport {
  rows: RestaurantReportRow[];
  /** The general restaurant fee of each market: rate % of the food, at least minimum. */
  generalFees: { market: string; currency: string; rate: number; minimum: number }[];
  minimumDiscountPercent: number;
}

/** A Trips fee on a section or a dish: «fixed» per piece or «percent» of the line. */
export interface RestaurantReportFee {
  name: string;
  type: string;
  value: number;
}

export interface RestaurantAgreement {
  notes?: string | null;
  startsAt?: string | null;
  endsAt?: string | null;
  fileUrl?: string | null;
  /** Commercial register pages kept for the company. */
  commercialDocuments?: number;
}

export type RestaurantAgreementSaved = Omit<RestaurantAgreement, 'commercialDocuments'>;

/** RestaurantReportRowDto: one restaurant in the admins' report. */
export interface RestaurantReportRow {
  id: number;
  name: string;
  logoUrl?: string | null;
  companyId: number;
  companyName: string;
  city?: string | null;
  area: string;
  /** EG / SA. */
  markets: string[];
  isPublished: boolean;
  isBlocked: boolean;
  isVisible: boolean;
  featuredUntil?: string | null;
  activatedAt?: string | null;
  dineIn: boolean;
  delivery: boolean;
  pickup: boolean;
  branchesCount: number;
  deliveryBranchesCount: number;
  /** legacy / discount / commission. */
  partnerModel: string;
  commissionRate?: number | null;
  hasCommissionDeal: boolean;
  minDiscountPercent?: number | null;
  maxDiscountPercent?: number | null;
  sectionDiscounts: { section: string; percent: number }[];
  dishesCount: number;
  /** null = the general fee; «fixed» per order; «percent» of the food. */
  tripsFeeType?: string | null;
  tripsFeeValue?: number | null;
  sectionFees: RestaurantReportFee[];
  dishFees: RestaurantReportFee[];
  rating: number;
  ratingCount: number;
  ordersCount: number;
  ordersLast30Days: number;
  agreement: RestaurantAgreement;
}

/** The cuisine keys the customer search understands (SearchVocabulary), in Trips Partners' order. */
export const CUISINE_KEYS = ['grill', 'home', 'seafood', 'cafe', 'desserts', 'oriental', 'pizza', 'burger'] as const;

/** APP.rsCu_grill …; any other cuisine as it is. */
export function cuisineLabel(key: string, tr: (k: string) => string): string {
  return (CUISINE_KEYS as readonly string[]).includes(key) ? tr('APP.rsCu_' + key) : key;
}

/** The request built from the restaurant as it is (the PUT replaces every field, the pictures' links too). */
export function restaurantRequest(r: StaffRestaurant): RestaurantRequest {
  return {
    name: r.name,
    description: r.description ?? null,
    logoUrl: r.logoUrl ?? null,
    coverImageUrl: r.coverImageUrl ?? null,
    cuisines: [...(r.cuisines ?? [])],
    area: r.area,
    city: r.city ?? null,
    address: r.address ?? null,
    latitude: r.latitude ?? null,
    longitude: r.longitude ?? null,
    phone: r.phone ?? null,
    acceptsDineIn: r.acceptsDineIn,
    slotMinutes: r.slotMinutes ?? null,
    seatsPerSlot: r.seatsPerSlot ?? null,
    maxPartySize: r.maxPartySize ?? null,
    bookingDaysAhead: r.bookingDaysAhead ?? null,
    minNoticeMinutes: r.minNoticeMinutes ?? null,
    ticketValidBeforeMinutes: r.ticketValidBeforeMinutes ?? null,
    ticketValidAfterMinutes: r.ticketValidAfterMinutes ?? null
  };
}

/** The dish as it is, for a PUT that changes one thing (its picture link and order are kept). */
export function dishRequest(m: RestaurantDish & { sortOrder?: number }): DishRequest {
  return {
    section: m.section ?? null,
    name: m.name,
    description: m.description ?? null,
    imageUrl: m.imageUrl ?? null,
    priceBefore: m.priceBefore,
    price: m.price,
    isAvailable: m.isAvailable,
    sortOrder: m.sortOrder ?? 0
  };
}

/** Where the restaurant screens live: under the admin's products or the vendor's. */
export function restaurantsBase(vendor: boolean): string {
  return vendor ? '/v/products/restaurants' : '/a/products/restaurants';
}

/** A vendor with no other module signed up as a restaurant (Trips Partners' mayStartRestaurant). */
export function mayStartRestaurant(s: { isVendor: boolean; travel: boolean; outings: boolean; hajj: boolean; hotels: boolean }): boolean {
  return s.isVendor && !(s.travel || s.outings || s.hajj || s.hotels);
}

/** The restaurants of the dashboard's market (StaffRestaurantsController + the admin's StaffRestaurantAdminController). */
@Injectable({ providedIn: 'root' })
export class RestaurantsApi {
  private readonly http = inject(StaffHttp);
  private readonly base = '/api/staff/restaurants';

  list(): Observable<StaffRestaurant[]> {
    return this.http.get<StaffRestaurant[]>('/api/staff/restaurants').pipe(map((d) => d ?? []));
  }

  get(id: number): Observable<StaffRestaurant> {
    return this.http.get<StaffRestaurant>(`/api/staff/restaurants/${id}`);
  }

  /** POST: an admin names the company (companyId); a vendor always gets its own. 422 NOT_A_RESTAURANT_PARTNER. */
  create(body: RestaurantRequest): Observable<StaffRestaurant> {
    return this.http.postEn<StaffRestaurant>(this.base, body);
  }

  update(id: number, body: RestaurantRequest): Observable<StaffRestaurant> {
    return this.http.putEn<StaffRestaurant>(`${this.base}/${id}`, body);
  }

  /** multipart: logo (one picture), commercialDocuments (up to 5 pictures or PDFs), images (photos, 20 kept); 10 MB each. */
  uploadFiles(id: number, files: { logo?: File | null; documents?: File[]; images?: File[] }): Observable<StaffRestaurant> {
    const fd = new FormData();
    if (files.logo) fd.append('logo', files.logo, files.logo.name);
    (files.documents ?? []).forEach((f) => fd.append('commercialDocuments', f, f.name));
    (files.images ?? []).forEach((f) => fd.append('images', f, f.name));
    return this.http.form<StaffRestaurant>('POST', `${this.base}/${id}/files`, fd);
  }

  deleteImage(id: number, imageId: number): Observable<StaffRestaurant> {
    return this.http.delete<StaffRestaurant>(`${this.base}/${id}/images/${imageId}`);
  }

  /** 422 RESTAURANT_NOT_READY without opening hours and an available dish. */
  setPublished(id: number, isPublished: boolean): Observable<StaffRestaurant> {
    return this.http.put<StaffRestaurant>(`${this.base}/${id}/publish`, { isPublished });
  }

  setHours(id: number, hours: RestaurantHour[]): Observable<StaffRestaurant> {
    return this.http.put<StaffRestaurant>(`${this.base}/${id}/hours`, { hours });
  }

  setDelivery(id: number, deliveryEnabled: boolean, zones: RestaurantZone[]): Observable<StaffRestaurant> {
    return this.http.putEn<StaffRestaurant>(`${this.base}/${id}/delivery`, { deliveryEnabled, zones });
  }

  /** 422 DISCOUNT_BELOW_MINIMUM on "price" when the Trips price is not the minimum discount off. */
  addDish(id: number, body: DishRequest): Observable<RestaurantDish> {
    return this.http.postEn<RestaurantDish>(`${this.base}/${id}/menu`, body);
  }

  updateDish(id: number, itemId: number, body: DishRequest): Observable<RestaurantDish> {
    return this.http.putEn<RestaurantDish>(`${this.base}/${id}/menu/${itemId}`, body);
  }

  deleteDish(id: number, itemId: number): Observable<unknown> {
    return this.http.delete(`${this.base}/${id}/menu/${itemId}`);
  }

  /** multipart "image": the dish's photo (JPG, PNG or WEBP up to 10 MB) → the dish with its new imageUrl. */
  uploadDishImage(id: number, itemId: number, file: File): Observable<RestaurantDish> {
    const fd = new FormData();
    fd.append('image', file, file.name);
    return this.http.form<RestaurantDish>('POST', `${this.base}/${id}/menu/${itemId}/image`, fd);
  }

  /** How the customer app shows the dish's photo (19 Dec 2026): auto, cutout or whole. */
  setDishPhotoStyle(id: number, itemId: number, style: string): Observable<unknown> {
    return this.http.putEn<unknown>(`${this.base}/${id}/menu/${itemId}/photo-style`, { style });
  }

  /** The icon one section shows in the customer app; null gives it back to the icon its name suggests. */
  setSectionIcon(id: number, section: string, icon: string | null): Observable<unknown> {
    return this.http.putEn<unknown>(`${this.base}/${id}/section-icons`, { sections: [{ section, icon }] });
  }

  /** «خصم القسم» for one section; null removes it (the dishes keep their prices). */
  setSectionDiscount(id: number, section: string, discountPercent: number | null): Observable<{ dishesRepriced: number }> {
    return this.http.putEn<{ dishesRepriced: number }>(`${this.base}/${id}/section-discounts`, { sections: [{ section, discountPercent }] });
  }

  /** «خصم القسم» for several sections in one call (21 Dec 2026: «خصم المنيو كله» sends every section). */
  setSectionDiscounts(id: number, sections: { section: string; discountPercent: number | null }[]): Observable<{ dishesRepriced: number }> {
    return this.http.putEn<{ dishesRepriced: number }>(`${this.base}/${id}/section-discounts`, { sections });
  }

  /** One PDF or 1–10 photos, read into a draft; nothing is saved. 503 MENU_IMPORT_UNAVAILABLE, 502 MENU_READ_FAILED. */
  readMenu(id: number, files: File[]): Observable<MenuDraft> {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f, f.name));
    return this.http.form<MenuDraft>('POST', `${this.base}/${id}/menu/import`, fd);
  }

  /**
   * Saves the checked draft: { dishes: [{ section, name, description?, priceBefore, price?, imageUrl? }], sectionDiscounts?,
   * defaultDiscountPercent? }. A dish's price (its own discount) wins over its section's discount, which wins over the
   * default one.
   */
  applyMenu(
    id: number,
    body: {
      dishes: { section: string; name: string; description?: string | null; priceBefore: number; price?: number; imageUrl?: string | null }[];
      sectionDiscounts?: { section: string; discountPercent: number }[];
      defaultDiscountPercent: number | null;
    }
  ): Observable<{ created: number; skipped: unknown[]; photosAdded?: number }> {
    return this.http.postEn<{ created: number; skipped: unknown[]; photosAdded?: number }>(`${this.base}/${id}/menu/import/apply`, body);
  }

  /** «تقرير المطاعم» (20 Dec 2026, admins): every restaurant of the market with its systems, fees, deal and agreement. */
  report(): Observable<RestaurantReport> {
    return this.http.get<RestaurantReport>('/api/staff/admin/restaurants/report').pipe(map((d) => ({ rows: d?.rows ?? [], generalFees: d?.generalFees ?? [], minimumDiscountPercent: d?.minimumDiscountPercent ?? 0 })));
  }

  /** The agreement's notes and from / to (yyyy-MM-dd); null clears a field. 422 "endsAt" when it ends before it starts. */
  setAgreement(id: number, body: { notes: string | null; startsAt: string | null; endsAt: string | null }): Observable<RestaurantAgreementSaved> {
    return this.http.putEn<RestaurantAgreementSaved>(`/api/staff/admin/restaurants/${id}/agreement`, body);
  }

  /** The signed agreement (a picture or a PDF, 10 MB); no file removes the stored one. */
  setAgreementFile(id: number, file: File | null): Observable<RestaurantAgreementSaved> {
    const fd = new FormData();
    if (file) fd.append('file', file, file.name);
    return this.http.form<RestaurantAgreementSaved>('POST', `/api/staff/admin/restaurants/${id}/agreement/file`, fd);
  }

  /** The bookings and delivery orders of one day (yyyy-MM-dd). */
  reservations(id: number, date: string): Observable<RestaurantReservation[]> {
    return this.http.get<RestaurantReservation[]>(`${this.base}/${id}/reservations`, { date }).pipe(map((d) => d ?? []));
  }

  /** Admin: switches a company's restaurants module on, so a restaurant can be added to it. */
  enableRestaurants(companyId: number): Observable<unknown> {
    return this.http.put(`/api/staff/admin/restaurants/companies/${companyId}/partner-model`, { isRestaurant: true });
  }

  /**
   * PUT api/staff/admin/restaurants/{id}/trips-fee {type: null | 'fixed' | 'percent', value}: the restaurant's own Trips fee
   * (admins only). 17 Dec 2026: with a section or a dish (menuItemId), that one's own fee (fixed = per piece; null = back
   * to its section's / the restaurant's).
   */
  setTripsFee(id: number, type: TripsFeeType, value: number | null, target?: TripsFeeTarget | null): Observable<StaffRestaurant> {
    const body: Record<string, unknown> = { type, value: type ? value : null };
    if (target?.menuItemId != null) body['menuItemId'] = target.menuItemId;
    else if (target?.section != null) body['section'] = target.section;
    return this.http.put<StaffRestaurant>(`/api/staff/admin/restaurants/${id}/trips-fee`, body);
  }

  /** PUT api/staff/admin/restaurants/{id}/blocked: hides it from customers (admins only). */
  setBlocked(id: number, isBlocked: boolean): Observable<unknown> {
    return this.http.put(`/api/staff/admin/restaurants/${id}/blocked`, { isBlocked });
  }

  /** PUT api/staff/admin/restaurants/{id}/featured: { months } adds months from now (or from the current end); { featuredUntil: null } ends it. */
  setFeatured(id: number, body: { months?: number; featuredUntil?: null }): Observable<unknown> {
    return this.http.put(`/api/staff/admin/restaurants/${id}/featured`, body);
  }
}

export type RestaurantTone = 'danger' | 'cancelled' | 'ok' | 'pending';

/** محظور / مش منشور / مستني الشركة تتفعّل / ظاهر للعملاء. */
export function restaurantState(r: StaffRestaurant): { label: string; tone: RestaurantTone } {
  if (r.isBlocked) return { label: 'APP.restaurantHidden', tone: 'danger' };
  if (!r.isPublished) return { label: 'APP.restaurantDraft', tone: 'cancelled' };
  if (!r.isVisible) return { label: 'APP.restaurantWaitsCompany', tone: 'pending' };
  return { label: 'APP.restaurantVisible', tone: 'ok' };
}

export function isFeatured(r: StaffRestaurant, now = new Date()): boolean {
  return !!r.featuredUntil && new Date(r.featuredUntil) > now;
}

/** The Trips fee of a restaurant: a fixed amount on every order, a percent of the order's food, or null (the general fee). */
export type TripsFeeType = 'fixed' | 'percent' | null;

/** Whose Trips fee a sheet sets (17 Dec 2026): the restaurant (null), a section, or a dish. */
export interface TripsFeeTarget {
  section?: string | null;
  menuItemId?: number | null;
  /** The section's or the dish's name, for the sheet's title. */
  name: string;
}

/** A section's own Trips fee, or null (17 Dec 2026). */
export function sectionTripsFee(r: Pick<StaffRestaurant, 'sectionTripsFees'> | null | undefined, section: string | null | undefined): { type: TripsFeeType; value: number | null } | null {
  const key = (section ?? '').trim().toLowerCase();
  if (!key) return null;
  const row = (r?.sectionTripsFees ?? []).find((f) => (f.section ?? '').trim().toLowerCase() === key);
  if (!row) return null;
  const fee = tripsFeeOf({ tripsFeeType: row.type, tripsFeeValue: row.value });
  return fee.type ? fee : null;
}

/** tripsFeeType/tripsFeeValue as the server sends them («Fixed», «percent», 1, 2...), read the same way. */
export function tripsFeeOf(r: Pick<StaffRestaurant, 'tripsFeeType' | 'tripsFeeValue'> | null | undefined): { type: TripsFeeType; value: number | null } {
  const t = String(r?.tripsFeeType ?? '').toLowerCase();
  const type: TripsFeeType = t === 'fixed' || t === '1' ? 'fixed' : t === 'percent' || t === '2' ? 'percent' : null;
  const v = r?.tripsFeeValue;
  return { type, value: type && typeof v === 'number' && !isNaN(v) ? v : null };
}
