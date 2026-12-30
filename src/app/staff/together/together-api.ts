import { Injectable, inject, signal } from '@angular/core';
import { Observable, map } from 'rxjs';
import { StaffHttp } from '../core/staff-http';
import { ApiPage, asPage } from '../core/query';

// ---------------- Trips Together for Trips' team (backend: api/staff/together, docs/TRIPS_TOGETHER_API.md) ----------------
// Admins only. View: the numbers, the groups, the reports and the audit. Moderate: a group's page, its messages and
// every action on it (all logged). Settings: the on/off switch and the limits.

/** AppContentSetting "together" (TogetherSettingsDto). */
export interface TogetherSettings {
  enabled: boolean;
  maxMembers: number;
  inviteDays: number;
  assistantName: string;
  /** {name} is the person who joined. */
  welcomeText: string;
  bannedWords: string[];
  messagesPerMinute: number;
  phoneInvitesPerHour: number;
  /** مساعد Trips answers @المساعد (phase 2). */
  aiEnabled: boolean;
  /** One of TOGETHER_AI_MODELS. */
  aiModel: string;
  /** What all groups may spend in a day, in dollars. */
  aiDailyCostUsd: number;
  aiRepliesPerGroupPerDay: number;
  /** Read only: the Anthropic key is on the server. */
  aiHasKey?: boolean;
  /** The safety filter (2 Dec 2026): every member's message is checked; breaking ones are hidden and reported. */
  filterEnabled: boolean;
  filterModel: string;
  /** Hidden messages in one group before the member can't write there. */
  filterStrikes: number;
  /** For how long, in hours. */
  filterBlockHours: number;
  /** The group closes once this many of its messages were hidden (default 3, 0 = never). */
  filterCloseAfter: number;
  /**
   * The group discount (3 Dec 2026): a group of N members booking its item for N people or more gets a discount,
   * from Trips' commission (the vendor still gets full price). Each kind of item has its own switch, N and percent.
   * With the customer's coupon only the bigger of the two applies.
   */
  tripDiscountOn: boolean;
  tripDiscountPeople: number;
  tripDiscountPercent: number;
  outingDiscountOn: boolean;
  outingDiscountPeople: number;
  outingDiscountPercent: number;
  umrahDiscountOn: boolean;
  umrahDiscountPeople: number;
  umrahDiscountPercent: number;
  /** A cheap outing (an adult at most freeOutingMaxPrice) booked for freeOutingPeople or more: one adult free. */
  freeOutingOn: boolean;
  freeOutingPeople: number;
  freeOutingMaxPrice: number;
  /** 4 Dec 2026: every *Percent is a percent of Trips' commission (at most 50); a level worth less than this many pounds per person isn't offered. */
  discountMinPerPerson?: number;
  /** More people, bigger discount (3 Dec 2026): up to 5 levels above the first, each with more people and no lower percent. */
  tripDiscountTiers?: TogetherDiscountTier[];
  outingDiscountTiers?: TogetherDiscountTier[];
  umrahDiscountTiers?: TogetherDiscountTier[];
  /** The discount counter in the group's chat, and one nudge after nudgeQuietHours with no message (0 = no nudge). */
  counterOn?: boolean;
  nudgeQuietHours?: number;
  /** The organizer's gift after the trip, when giftPeople or more booked with the group: a fixed amount or a percent of what the group paid (at most giftMax, 0 = no cap). */
  giftOn?: boolean;
  giftPeople?: number;
  giftType?: 'amount' | 'percent';
  giftAmount?: number;
  giftPercent?: number;
  giftMax?: number;
  giftAfterDays?: number;
  giftMaxPerMonth?: number;
  /** «كل واحد يدفع نصيبه»: the group's discount is kept holdHours for each member to pay their part (only the discount, not the seats). */
  holdOn?: boolean;
  holdHours?: number;
  holdMinPeople?: number;
  holdReminderHours?: number;
  /**
   * More ideas (6 Dec 2026): each is the admin's own switch, off by default, and the app shows an idea only while it is
   * on. Every *Percent is a percent of Trips' commission (except walletSplitPercent: a share of the group discount);
   * on one booking the discount, the extras, the credits and the gift never pass half the commission (server enforced).
   */
  showGroupSavingOn?: boolean;
  walletSplitOn?: boolean;
  walletSplitPercent?: number;
  earlyPayOn?: boolean;
  earlyPayHours?: number;
  earlyPayPercent?: number;
  lastSeatsOn?: boolean;
  lastSeatsDays?: number;
  lastSeatsPercent?: number;
  weekdayOn?: boolean;
  /** 0 = Sunday … 6 = Saturday. */
  weekdayDays?: number[];
  weekdayPercent?: number;
  firstGroupOn?: boolean;
  repeatOn?: boolean;
  repeatDays?: number;
  repeatPercent?: number;
  inviteNewOn?: boolean;
  inviteNewPercent?: number;
  inviteNewMax?: number;
  challengeOn?: boolean;
  challengePrize?: number;
  challengeMinPeople?: number;
  companyOn?: boolean;
  companyMinPeople?: number;
  assistantOffersOn?: boolean;
  oneMoreOn?: boolean;
  /** The app pages «خطط مع أصحابك» shows on (22 Dec 2026): TOGETHER_CARD_PLACES; empty = none, trips until chosen. */
  cardPlaces?: TogetherCardPlace[];
}

/** Trips, outings, Hajj and Umrah: the item types the server uses. */
export const TOGETHER_CARD_PLACES = ['trip', 'picnic', 'religion'] as const;
export type TogetherCardPlace = (typeof TOGETHER_CARD_PLACES)[number];

/** TogetherAnalyticsDto (6 Dec 2026): groups made and bookings in the range; money in pounds. */
export interface TogetherAnalytics {
  from: string;
  to: string;
  groups: number;
  groupsWithFriends: number;
  groupsThatBooked: number;
  bookedPercent: number;
  joined: number;
  joinedFromLink: number;
  joinedFromPhone: number;
  phoneInvites: number;
  phoneInvitesAccepted: number;
  linkOpens: number;
  linkOpensAndroid: number;
  linkOpensIphone: number;
  linkOpensOther: number;
  /** Accounts made at most 7 days before joining by an invite (installed for it). */
  newCustomers: number;
  newCustomersBooked: number;
  newCustomersRevenue: number;
  bookings: number;
  people: number;
  averagePeople: number;
  /** What customers paid. */
  revenue: number;
  commission: number;
  discounts: number;
  creditsPaid: number;
  creditsPending: number;
  gifts: number;
  challengePrizes: number;
  netCommission: number;
  byType: TogetherAnalyticsType[];
  ideas: TogetherAnalyticsIdea[];
  topItems: TogetherAnalyticsItem[];
  topGroups: TogetherAnalyticsGroup[];
  days: TogetherAnalyticsDay[];
  companyRequests: number;
  companyRequestsNew: number;
}

export interface TogetherAnalyticsType {
  /** "trip", "picnic" or "religion". */
  itemType: string;
  bookings: number;
  people: number;
  revenue: number;
  commission: number;
  discounts: number;
}

export interface TogetherAnalyticsIdea {
  /** first, early, lastSeats, weekday, split, repeat, invite, held, free, gift or challenge. */
  kind: string;
  bookings: number;
  revenue: number;
  cost: number;
}

export interface TogetherAnalyticsItem {
  itemType: string;
  itemId: number;
  name?: string | null;
  bookings: number;
  people: number;
  revenue: number;
}

export interface TogetherAnalyticsGroup {
  groupId: number;
  title: string;
  members: number;
  bookings: number;
  people: number;
  revenue: number;
}

export interface TogetherAnalyticsDay {
  date: string;
  groups: number;
  joined: number;
  bookings: number;
  revenue: number;
}

/** The statuses of a «جروب شركة أو جامعة؟» request, in order. */
export const COMPANY_REQUEST_STATUSES = ['new', 'contacted', 'booked', 'closed'] as const;

/** TogetherCompanyRequestDto. */
export interface TogetherCompanyRequest {
  id: number;
  userId: number;
  customerName: string;
  company: string;
  contactName: string;
  phone: string;
  people: number;
  when?: string | null;
  itemType?: string | null;
  itemId?: number | null;
  itemName?: string | null;
  notes?: string | null;
  /** new, contacted, booked or closed. */
  status: string;
  staffNote?: string | null;
  createdAt: string;
  handledAt?: string | null;
}

export interface TogetherDiscountTier {
  people: number;
  percent: number;
}

/** The models the backend accepts (TogetherSettingsStore.AiModels); Sonnet 5.5 is the owner's pick. */
export const TOGETHER_AI_MODELS = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'] as const;

/** TogetherAiUsageDto: what مساعد Trips answered and cost (dollars). */
export interface TogetherAiUsage {
  hasKey: boolean;
  enabled: boolean;
  model: string;
  dailyCapUsd: number;
  todayCostUsd: number;
  todayReplies: number;
  totalCostUsd: number;
  totalReplies: number;
  filterChecks: number;
  filterFlags: number;
  days: { date: string; replies: number; failed: number; costUsd: number }[];
  models: { model: string; replies: number; costUsd: number }[];
}

/** TogetherStatsDto: groups made in the range (default the last 30 days). */
export interface TogetherStats {
  groups: number;
  activeGroups: number;
  bookedGroups: number;
  closedGroups: number;
  messages: number;
  averageMembers: number;
  phoneInvites: number;
  joinedFromLink: number;
  joinedFromPhone: number;
  openReports: number;
  bookings: number;
  bookingsTotal: number;
}

export type TogetherGroupStatus = 'active' | 'booked' | 'closed' | string;

/** TogetherStaffGroupRowDto. */
export interface TogetherGroupRow {
  id: number;
  title: string;
  status: TogetherGroupStatus;
  ownerName: string;
  ownerUserId: number;
  membersCount: number;
  itemName?: string | null;
  /** "trip", "picnic" or "religion". */
  itemType?: string | null;
  openReports: number;
  assistantEnabled: boolean;
  createdAt: string;
  lastMessageAt?: string | null;
}

/** TogetherStaffMemberDto. */
export interface TogetherMember {
  userId: number;
  name: string;
  phone?: string | null;
  isOwner: boolean;
  /** "created", "link" or "phone". */
  joinedFrom: string;
  joinedAt: string;
  hiddenFromAssistant: boolean;
  accountBlocked: boolean;
  /** The safety filter stopped them writing in this group until then. */
  writeBlockedUntil?: string | null;
}

/** TogetherStaffReportDto. */
export interface TogetherReport {
  id: number;
  groupId: number;
  groupTitle: string;
  messageId?: number | null;
  messageText?: string | null;
  /** The picture of a reported message (30 Dec 2026). */
  messageImageUrl?: string | null;
  messageSenderUserId?: number | null;
  messageSenderName?: string | null;
  reporterName: string;
  /** The safety filter made it: the message is hidden already; dismissing puts it back. */
  byFilter?: boolean;
  /** "abuse", "inappropriate", "scam", "harassment" or "other". */
  reason: string;
  note?: string | null;
  /** "open", "resolved" or "dismissed". */
  status: string;
  createdAt: string;
}

export interface TogetherItem {
  type: string;
  id: number;
  name?: string | null;
  imageUrl?: string | null;
  price?: number | null;
}

export interface TogetherPlanPart {
  userId: number;
  name: string;
  adults: number;
  children: number;
  amount: number;
  settled: boolean;
}

/** TogetherPlanDto: the cost split, one member paying for everyone. */
export interface TogetherPlan {
  id: number;
  item?: TogetherItem | null;
  adultPrice: number;
  childPrice: number;
  total: number;
  adults: number;
  children: number;
  /** "open", "booked" or "cancelled". */
  status: string;
  payerUserId?: number | null;
  payerName?: string | null;
  bookingId?: number | null;
  parts: TogetherPlanPart[];
}

/** TogetherStaffGroupDto. */
export interface TogetherGroup {
  group: TogetherGroupRow;
  closedReason?: string | null;
  closedAt?: string | null;
  inviteCode: string;
  inviteExpiresAt: string;
  item?: TogetherItem | null;
  members: TogetherMember[];
  reports: TogetherReport[];
  plan?: TogetherPlan | null;
  messagesCount: number;
  /** مساعد Trips in this group: its answers and their cost in dollars. */
  aiReplies?: number;
  aiCostUsd?: number;
}

export interface TogetherPollOption {
  id: number;
  label: string;
  item?: TogetherItem | null;
  votes: number;
}

export interface TogetherPoll {
  id: number;
  question: string;
  multiChoice: boolean;
  closesAt?: string | null;
  closed: boolean;
  voters: number;
  options: TogetherPollOption[];
}

/** TogetherMessageDto. Staff see the text of removed messages too. */
export interface TogetherMessage {
  id: number;
  /** "member", "assistant", "system" or "staff". */
  sender: string;
  senderUserId?: number | null;
  senderName?: string | null;
  senderImageUrl?: string | null;
  /** "text", "image", "item", "poll", "plan", "booking" or "system". */
  kind: string;
  /** Of a picture this is a note for older customer apps: what the member wrote with it is `caption`. */
  text?: string | null;
  imageUrl?: string | null;
  caption?: string | null;
  item?: TogetherItem | null;
  poll?: TogetherPoll | null;
  plan?: TogetherPlan | null;
  replyToMessageId?: number | null;
  /** Deleted by its sender or hidden by Trips' team. */
  removed: boolean;
  /** "sender", "team" or "filter". */
  removedBy?: string | null;
  /** Why the safety filter hid it. */
  filterReason?: string | null;
  createdAt: string;
}

export interface TogetherMessagesPage {
  messages: TogetherMessage[];
  hasOlder: boolean;
  lastReadMessageId: number;
}

/** TogetherAuditRowDto. */
export interface TogetherAuditRow {
  groupId: number;
  groupTitle: string;
  staffName: string;
  action: string;
  detail?: string | null;
  at: string;
}

export interface TogetherGroupsQuery {
  q?: string | null;
  /** "reported", "active", "booked" or "closed". */
  status?: string | null;
  itemType?: string | null;
  from?: string | null;
  to?: string | null;
  pageIndex?: number;
  pageSize?: number;
}

export type TogetherResolveAction = 'hide_message' | 'remove_member' | 'block_account' | 'close_group' | 'dismiss';

@Injectable({ providedIn: 'root' })
export class TogetherApi {
  private readonly http = inject(StaffHttp);
  private readonly base = '/api/staff/together';
  /** «جديد» company requests, for the tab's badge (null until known). */
  readonly newCompanies = signal<number | null>(null);
  private newCompaniesAsked = false;

  /** Asks once per session for the «جديد» count; the pages that list them keep it fresh afterwards. */
  loadNewCompanies(): void {
    if (this.newCompaniesAsked) return;
    this.newCompaniesAsked = true;
    this.companyRequests('new').subscribe({ next: (r) => this.newCompanies.set(r.length), error: () => this.newCompanies.set(null) });
  }

  settings(): Observable<TogetherSettings> {
    return this.http.get<TogetherSettings>(`${this.base}/settings`);
  }

  saveSettings(s: TogetherSettings): Observable<TogetherSettings> {
    return this.http.put<TogetherSettings>(`${this.base}/settings`, s);
  }

  aiUsage(days = 14): Observable<TogetherAiUsage> {
    return this.http.get<TogetherAiUsage>(`${this.base}/ai-usage`, { days });
  }

  /** from / to as yyyy-MM-dd; none = the last 30 days. */
  stats(from?: string | null, to?: string | null): Observable<TogetherStats> {
    return this.http.get<TogetherStats>(`${this.base}/stats`, { from, to });
  }

  /** Group analytics (6 Dec 2026). from / to as yyyy-MM-dd; none = the last 30 days. */
  analytics(from?: string | null, to?: string | null): Observable<TogetherAnalytics> {
    return this.http.get<TogetherAnalytics>(`${this.base}/analytics`, { from, to });
  }

  /** «جروب شركة أو جامعة؟» requests; no status = all. */
  companyRequests(status?: string | null): Observable<TogetherCompanyRequest[]> {
    return this.http.get<TogetherCompanyRequest[]>(`${this.base}/company-requests`, { status: status || null });
  }

  /** Moderate. */
  updateCompanyRequest(id: number, body: { status: string; staffNote: string | null }): Observable<TogetherCompanyRequest> {
    return this.http.put<TogetherCompanyRequest>(`${this.base}/company-requests/${id}`, body);
  }

  /** Reported groups first, then by last activity. */
  groups(q: TogetherGroupsQuery): Observable<ApiPage<TogetherGroupRow>> {
    return this.http.get<unknown>(`${this.base}/groups`, { ...q }).pipe(map((d) => asPage<TogetherGroupRow>(d)));
  }

  /** Moderate; logged as "open". */
  group(id: number): Observable<TogetherGroup> {
    return this.http.get<TogetherGroup>(`${this.base}/groups/${id}`);
  }

  /** Moderate; oldest first. No beforeId / afterId = the latest page (logged as "read_messages"). */
  messages(id: number, o: { beforeId?: number | null; afterId?: number | null; pageSize?: number } = {}): Observable<TogetherMessagesPage> {
    return this.http.get<TogetherMessagesPage>(`${this.base}/groups/${id}/messages`, { beforeId: o.beforeId, afterId: o.afterId, pageSize: o.pageSize });
  }

  /** status: open (default), resolved, dismissed or all (the latest 200). */
  reports(status: string = 'open'): Observable<TogetherReport[]> {
    return this.http.get<TogetherReport[]>(`${this.base}/reports`, { status });
  }

  /** One decision settles every open report on the same message (or the whole group for close_group). */
  resolve(reportId: number, action: TogetherResolveAction, reason?: string | null): Observable<TogetherGroup> {
    return this.http.post<TogetherGroup>(`${this.base}/reports/${reportId}/resolve`, { action, reason: reason ?? null });
  }

  close(id: number, reason: string | null): Observable<TogetherGroup> {
    return this.http.post<TogetherGroup>(`${this.base}/groups/${id}/close`, { reason });
  }

  reopen(id: number): Observable<TogetherGroup> {
    return this.http.post<TogetherGroup>(`${this.base}/groups/${id}/reopen`, {});
  }

  /** Gone from the members' apps; a booking made from it stays. */
  delete(id: number): Observable<boolean> {
    return this.http.delete<boolean>(`${this.base}/groups/${id}`);
  }

  /** Out, and can't come back with the link. */
  removeMember(id: number, userId: number): Observable<TogetherGroup> {
    return this.http.delete<TogetherGroup>(`${this.base}/groups/${id}/members/${userId}`);
  }

  setOwner(id: number, userId: number): Observable<TogetherGroup> {
    return this.http.post<TogetherGroup>(`${this.base}/groups/${id}/owner/${userId}`, {});
  }

  assistant(id: number, on: boolean): Observable<TogetherGroup> {
    return this.http.post<TogetherGroup>(`${this.base}/groups/${id}/assistant`, {}, { on });
  }

  /** The share link stops working; the owner can make a new one from the app. */
  revokeInvite(id: number): Observable<TogetherGroup> {
    return this.http.post<TogetherGroup>(`${this.base}/groups/${id}/invite-code/revoke`, {});
  }

  /** A message from Trips' team (the members get a push). */
  staffMessage(id: number, text: string): Observable<TogetherMessage> {
    return this.http.post<TogetherMessage>(`${this.base}/groups/${id}/messages`, { text });
  }

  audit(o: { groupId?: number | null; pageIndex?: number; pageSize?: number } = {}): Observable<ApiPage<TogetherAuditRow>> {
    return this.http
      .get<unknown>(`${this.base}/audit`, { groupId: o.groupId, pageIndex: o.pageIndex ?? 1, pageSize: o.pageSize ?? 30 })
      .pipe(map((d) => asPage<TogetherAuditRow>(d)));
  }
}
