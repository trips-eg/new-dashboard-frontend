import { fmtDate, fmtNum } from '../core/format';
import { RestaurantReport, RestaurantReportFee, RestaurantReportRow } from './restaurants-api';

/**
 * «تقرير المطاعم» (20 Dec 2026, the owner: «تقرير للادمن يبقى فيه كل مطعم بنظامه ونسبة خصمه والرسوم والاتفاق ازاي … في
 * الشاشة نفسها»): how a row reads, the filters, and its Excel (CSV) sheet. Kept apart from the screen so the specs
 * check them alone.
 */

type Tr = (key: string, params?: Record<string, unknown>) => string;

export type ReportSystem = 'delivery' | 'pickup' | 'dineIn';
export type ReportStatus = 'visible' | 'hidden' | 'blocked';
export type ReportDeal = 'discount' | 'commission' | 'legacy';

export interface ReportFilter {
  search: string;
  system: ReportSystem | '';
  status: ReportStatus | '';
  deal: ReportDeal | '';
}

export function reportFilter(p: Partial<ReportFilter> = {}): ReportFilter {
  return { search: '', system: '', status: '', deal: '', ...p };
}

/** موقوف (an admin hid it), ظاهر (customers see it), else مخفي (not published, or its company off). */
export function reportStatus(r: RestaurantReportRow): ReportStatus {
  return r.isBlocked ? 'blocked' : r.isVisible ? 'visible' : 'hidden';
}

export const REPORT_STATUS_KEY: Record<ReportStatus, string> = { visible: 'RREP.stVisible', hidden: 'RREP.stHidden', blocked: 'RREP.stBlocked' };
export const REPORT_SYSTEM_KEY: Record<ReportSystem, string> = { delivery: 'RREP.sysDelivery', pickup: 'RREP.sysPickup', dineIn: 'RREP.sysDineIn' };

/** The systems a restaurant works with, in the app's order: delivery, pickup, a table. */
export function reportSystems(r: RestaurantReportRow): ReportSystem[] {
  return [...(r.delivery ? ['delivery' as const] : []), ...(r.pickup ? ['pickup' as const] : []), ...(r.dineIn ? ['dineIn' as const] : [])];
}

export function reportDeal(r: RestaurantReportRow): ReportDeal {
  const m = (r.partnerModel ?? '').toLowerCase();
  return m === 'discount' || m === 'commission' ? m : 'legacy';
}

/** «قديم» / «خصم» / «عمولة 12%». */
export function dealLabel(r: RestaurantReportRow, tr: Tr): string {
  const d = reportDeal(r);
  if (d === 'commission') return r.commissionRate != null ? tr('RREP.dealCommissionN', { n: fmtNum(r.commissionRate) }) : tr('RREP.dealCommission');
  return tr(d === 'discount' ? 'RREP.dealDiscount' : 'RREP.dealLegacy');
}

/** «20%» or «10–25%» of the dishes' discounts; «—» when nothing is offered. */
export function discountRange(r: RestaurantReportRow): string {
  const lo = r.minDiscountPercent;
  const hi = r.maxDiscountPercent;
  if (lo == null && hi == null) return '—';
  const a = lo ?? hi!;
  const b = hi ?? lo!;
  return Math.abs(a - b) < 0.005 ? `${fmtNum(a)}%` : `${fmtNum(a)}–${fmtNum(b)}%`;
}

/** The currency of a restaurant's market (its first one): ج.م for Egypt, ر.س for Saudi Arabia. */
export function reportCurrency(r: RestaurantReportRow, report: Pick<RestaurantReport, 'generalFees'> | null | undefined): string {
  const market = r.markets?.[0] ?? 'EG';
  return report?.generalFees?.find((g) => g.market === market)?.currency ?? (market === 'SA' ? 'ر.س' : 'ج.م');
}

/** «30 ج.م على الأوردر» / «5% من الأكل» / «العامة» (the market's general fee). */
export function feeLine(r: RestaurantReportRow, tr: Tr, currency = 'ج.م'): string {
  const v = fmtNum(r.tripsFeeValue ?? 0);
  if (r.tripsFeeType === 'fixed') return tr('RREP.feeFixed', { v, c: currency });
  if (r.tripsFeeType === 'percent') return tr('RREP.feePercent', { v });
  return tr('RREP.feeGeneral');
}

/** «+2 أقسام · +3 أصناف»: the sections and dishes with a fee of their own; empty without. */
export function feeExtras(r: RestaurantReportRow, tr: Tr): string {
  return [
    ...(r.sectionFees?.length ? [tr('RREP.feeSectionsN', { n: fmtNum(r.sectionFees.length) })] : []),
    ...(r.dishFees?.length ? [tr('RREP.feeDishesN', { n: fmtNum(r.dishFees.length) })] : [])
  ].join(' · ');
}

/** A section's or a dish's own fee: «7 ج.م على كل قطعة» / «10% من سعره». */
export function partFeeLine(f: RestaurantReportFee, tr: Tr): string {
  return tr(f.type === 'fixed' ? 'RD.feePieceLine' : 'RD.feeItemPercentLine', { v: fmtNum(f.value) });
}

/** «⭐ 4.3 (12)»; «—» when nobody rated it. */
export function ratingCell(r: RestaurantReportRow): string {
  return r.ratingCount > 0 ? `⭐ ${fmtNum(Math.round(r.rating * 10) / 10)} (${fmtNum(r.ratingCount)})` : '—';
}

/** «من 1 يناير 2027 لحد 31 ديسمبر 2027», one side when only one is set; empty without dates. */
export function agreementDates(r: RestaurantReportRow, ar: boolean, tr: Tr): string {
  const a = r.agreement ?? {};
  const from = a.startsAt ? fmtDate(a.startsAt, ar) : null;
  const to = a.endsAt ? fmtDate(a.endsAt, ar) : null;
  if (from && to) return tr('RREP.fromTo', { from, to });
  if (from) return tr('RREP.fromOnly', { from });
  if (to) return tr('RREP.toOnly', { to });
  return '';
}

/** The notes cut to [max] characters, with «…». */
export function shortNotes(notes: string | null | undefined, max = 60): string {
  const t = (notes ?? '').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t;
}

/** Arabic letters as the search compares them (أ/إ/آ → ا, ة → ه, ى → ي), lower case. */
function norm(s: string | null | undefined): string {
  return (s ?? '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
}

/** The rows the search and the three filters (system, status, deal) leave. */
export function filterReport(rows: RestaurantReportRow[], f: ReportFilter): RestaurantReportRow[] {
  const q = norm(f.search);
  return rows.filter(
    (r) =>
      (!f.system || reportSystems(r).includes(f.system)) &&
      (!f.status || reportStatus(r) === f.status) &&
      (!f.deal || reportDeal(r) === f.deal) &&
      (!q || [r.name, r.companyName, r.area, r.city].some((x) => norm(x).includes(q)))
  );
}

/** The summary at the top: how many restaurants, and how many deliver, take pickups and tables. */
export function reportSummary(rows: RestaurantReportRow[]): { total: number; delivery: number; pickup: number; dineIn: number } {
  return {
    total: rows.length,
    delivery: rows.filter((r) => r.delivery).length,
    pickup: rows.filter((r) => r.pickup).length,
    dineIn: rows.filter((r) => r.dineIn).length
  };
}

/** «5% من الأكل · أقل حاجة 10 ج.م» of a market's general fee. */
export function generalFeeLine(g: RestaurantReport['generalFees'][number], tr: Tr): string {
  return tr('RREP.generalFeeLine', { rate: fmtNum(g.rate), min: fmtNum(g.minimum), c: g.currency });
}

/** The table as a CSV that Excel opens in Arabic (a BOM, quoted cells, CRLF), one row per restaurant. */
export function reportCsv(rows: RestaurantReportRow[], report: Pick<RestaurantReport, 'generalFees'> | null, tr: Tr, ar: boolean): string {
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = [
    'RREP.colRestaurant', 'APP.company', 'RREP.colArea', 'RREP.colSystems', 'RREP.colBranches', 'RREP.colDeliveringBranches', 'RREP.colMarkets',
    'RREP.colDeal', 'RREP.colDiscount', 'RREP.colFee', 'RREP.colFeeExtras', 'RREP.colRating', 'RREP.colRatings', 'RREP.colOrders', 'RREP.colOrders30',
    'RREP.colStatus', 'RREP.colAgreementDates', 'RREP.colAgreementNotes', 'RREP.colAgreementFile'
  ].map((k) => cell(tr(k)));
  const lines = rows.map((r) =>
    [
      r.name,
      r.companyName,
      [r.area, r.city].filter((x) => !!x).join('، '),
      reportSystems(r).map((s) => tr(REPORT_SYSTEM_KEY[s])).join(' · '),
      r.branchesCount,
      r.deliveryBranchesCount,
      (r.markets ?? []).join(' '),
      dealLabel(r, tr),
      discountRange(r),
      feeLine(r, tr, reportCurrency(r, report)),
      feeExtras(r, tr),
      r.ratingCount > 0 ? fmtNum(Math.round(r.rating * 10) / 10) : '',
      r.ratingCount,
      r.ordersCount,
      r.ordersLast30Days,
      tr(REPORT_STATUS_KEY[reportStatus(r)]),
      agreementDates(r, ar, tr),
      (r.agreement?.notes ?? '').replace(/\r?\n/g, ' '),
      r.agreement?.fileUrl ? tr('RREP.yes') : ''
    ]
      .map(cell)
      .join(',')
  );
  return '\uFEFF' + [head.join(','), ...lines].join('\r\n') + '\r\n';
}
