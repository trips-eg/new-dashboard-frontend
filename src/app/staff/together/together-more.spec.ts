import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffDialogs } from '../ui/dialogs';
import { StaffSession } from '../core/session';
import { TogetherApi, TogetherAnalytics, TogetherCompanyRequest, TogetherSettings } from './together-api';
import { TogetherSettingsComponent } from './together.component';
import { IDEAS, ideasBody, ideasForm } from './together-ideas';
import { TogetherAnalyticsComponent, TogetherCompaniesComponent } from './together-more.component';

/** 6 Dec 2026: «أفكار زيادة للجروبات» in the settings, «تحليلات الجروبات» and «طلبات الشركات». */
describe('Trips Together: more ideas, analytics, company requests', () => {
  const base: TogetherSettings = {
    enabled: true, maxMembers: 20, inviteDays: 14, assistantName: 'مساعد Trips', welcomeText: 'أهلاً {name}', bannedWords: [],
    messagesPerMinute: 20, phoneInvitesPerHour: 20, aiEnabled: true, aiModel: 'claude-sonnet-5-5', aiDailyCostUsd: 5, aiRepliesPerGroupPerDay: 20,
    filterEnabled: true, filterModel: 'claude-haiku-5-5', filterStrikes: 2, filterBlockHours: 24, filterCloseAfter: 3,
    tripDiscountOn: true, tripDiscountPeople: 4, tripDiscountPercent: 25, outingDiscountOn: false, outingDiscountPeople: 4, outingDiscountPercent: 25,
    umrahDiscountOn: false, umrahDiscountPeople: 4, umrahDiscountPercent: 25, freeOutingOn: false, freeOutingPeople: 5, freeOutingMaxPrice: 300,
    discountMinPerPerson: 20, tripDiscountTiers: [{ people: 6, percent: 35 }]
  };
  const req = (x: Partial<TogetherCompanyRequest> = {}): TogetherCompanyRequest => ({
    id: 1, userId: 9, customerName: 'منى', company: 'شركة النيل', contactName: 'أحمد', phone: '01000000000', people: 30, when: 'يناير',
    itemType: 'trip', itemId: 5, itemName: 'دهب', notes: null, status: 'new', staffNote: null, createdAt: '2026-12-05T10:00:00', handledAt: null, ...x
  });
  let current: TogetherSettings;
  let saved: TogetherSettings[];
  let updates: { id: number; body: any }[];
  let companyRows: TogetherCompanyRequest[];
  let asked: { from?: string | null; to?: string | null }[];
  let errors: string[];
  let api: any;

  beforeEach(() => {
    current = { ...base };
    saved = [];
    updates = [];
    errors = [];
    asked = [];
    companyRows = [req(), req({ id: 2, status: 'contacted', staffNote: 'اتصلنا' })];
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideHttpClient(),
        { provide: ToastrService, useValue: { error: (m: string) => errors.push(m), success: () => undefined } },
        { provide: StaffSession, useValue: { can: () => true } },
        { provide: StaffDialogs, useValue: { confirm: () => Promise.resolve(true), ask: () => Promise.resolve('') } }
      ]
    });
    api = TestBed.inject(TogetherApi);
    spyOn(api, 'settings').and.callFake(() => of(current));
    spyOn(api, 'aiUsage').and.returnValue(of(null as any));
    spyOn(api, 'saveSettings').and.callFake((s: TogetherSettings) => { saved.push(s); current = s; return of(s); });
    spyOn(api, 'analytics').and.callFake((from?: string | null, to?: string | null) => { asked.push({ from, to }); return of(analytics()); });
    spyOn(api, 'companyRequests').and.callFake((status?: string | null) => of(companyRows.filter((r) => !status || r.status === status)));
    spyOn(api, 'updateCompanyRequest').and.callFake((id: number, body: any) => { updates.push({ id, body }); return of({ ...companyRows.find((r) => r.id === id)!, ...body, handledAt: '2026-12-06T09:00:00' }); });
    const t = TestBed.inject(TranslateService);
    t.setTranslation('ar', { TOGETHER: { egp: 'ج', idea_earlyPay: 'خصم زيادة لو حجزوا بدري', ideaWithinHours: 'خلال كام ساعة', ideaRange: '{{idea}} — {{field}}: {{min}}-{{max}}', ideaNoDays: 'no days', anType_trip: 'رحلات', anIdea_early: 'حجز بدري' } });
    t.use('ar');
  });

  function analytics(): TogetherAnalytics {
    return {
      from: '2026-11-07', to: '2026-12-06', groups: 40, groupsWithFriends: 25, groupsThatBooked: 10, bookedPercent: 25,
      joined: 90, joinedFromLink: 60, joinedFromPhone: 30, phoneInvites: 50, phoneInvitesAccepted: 30,
      linkOpens: 200, linkOpensAndroid: 150, linkOpensIphone: 40, linkOpensOther: 10, newCustomers: 12, newCustomersBooked: 3, newCustomersRevenue: 8400,
      bookings: 12, people: 60, averagePeople: 5, revenue: 168000, commission: 16800, discounts: 3000, creditsPaid: 500, creditsPending: 700,
      gifts: 200, challengePrizes: 500, netCommission: 11900,
      byType: [{ itemType: 'trip', bookings: 8, people: 40, revenue: 140000, commission: 14000, discounts: 2500 }],
      ideas: [{ kind: 'early', bookings: 3, revenue: 30000, cost: 600 }],
      topItems: [], topGroups: [{ groupId: 7, title: 'صحاب الجامعة', members: 8, bookings: 2, people: 8, revenue: 22400 }],
      days: [{ date: '2026-12-05T00:00:00', groups: 2, joined: 5, bookings: 1, revenue: 2800 }, { date: '2026-12-06T00:00:00', groups: 1, joined: 2, bookings: 0, revenue: 0 }],
      companyRequests: 2, companyRequestsNew: 1
    };
  }

  it('reads the contract defaults when the settings have no idea fields, all ideas off', () => {
    const f = ideasForm({});
    expect(IDEAS.length).toBe(12);
    expect(IDEAS.every((i) => f[i.on] === false)).toBeTrue();
    expect(f.walletSplitPercent).toBe('50');
    expect(f.earlyPayHours).toBe('24');
    expect(f.lastSeatsPercent).toBe('15');
    expect(f.weekdayDays).toEqual([0, 1, 2, 3]);
    expect(f.repeatDays).toBe('60');
    expect(f.inviteNewMax).toBe('100');
    expect(f.challengePrize).toBe('500');
    expect(f.challengeMinPeople).toBe('6');
    expect(f.companyMinPeople).toBe('15');
  });

  it('turns the form back into settings fields (Arabic digits too) and checks the ranges', () => {
    const f = ideasForm({ weekdayOn: true, weekdayDays: [5, 1, 1, 9] });
    expect(f.weekdayDays).toEqual([1, 5]);
    f.earlyPayHours = '٤٨';
    f.walletSplitPercent = '40';
    let r = ideasBody(f);
    expect(r.problem).toBeNull();
    expect(r.body.earlyPayHours).toBe(48);
    expect(r.body.walletSplitPercent).toBe(40);
    expect(r.body.weekdayDays).toEqual([1, 5]);

    f.earlyPayHours = '400';
    r = ideasBody(f);
    expect(r.problem).toEqual({ idea: 'earlyPay', field: 'ideaWithinHours', min: 1, max: 336 });
    f.earlyPayHours = '24';
    f.weekdayDays = [];
    expect(ideasBody(f).problem).toEqual({ idea: 'weekday', noDays: true });
    f.weekdayOn = false;
    expect(ideasBody(f).problem).toBeNull();
  });

  it('saves every idea with the existing settings PUT, keeping the other settings, and reads them back', async () => {
    current = { ...base, challengeOn: true, challengePrize: 750, weekdayDays: [4] };
    const c = TestBed.runInInjectionContext(() => new TogetherSettingsComponent());
    c.ngOnInit();
    expect(c.ideas!.challengeOn).toBeTrue();
    expect(c.ideas!.challengePrize).toBe('750');
    c.ideas!.walletSplitOn = true;
    c.ideas!.walletSplitPercent = '30';
    c.ideas!.companyOn = true;
    c.ideas!.companyMinPeople = '20';
    c.ideas!.oneMoreOn = true;
    await c.save();
    expect(saved.length).toBe(1);
    const s = saved[0];
    expect(s.tripDiscountTiers).toEqual([{ people: 6, percent: 35 }]);
    expect(s.maxMembers).toBe(20);
    expect(s).toEqual(jasmine.objectContaining({
      walletSplitOn: true, walletSplitPercent: 30, companyOn: true, companyMinPeople: 20, oneMoreOn: true, challengeOn: true, challengePrize: 750,
      weekdayOn: false, weekdayDays: [4], earlyPayOn: false, earlyPayHours: 24, earlyPayPercent: 10, showGroupSavingOn: false, assistantOffersOn: false
    }));
    expect(c.ideas!.walletSplitPercent).toBe('30');
  });

  it('saves the pages the plan card shows on; trips until chosen', async () => {
    const c = TestBed.runInInjectionContext(() => new TogetherSettingsComponent());
    c.ngOnInit();
    expect(c.cardPlaces).toEqual(['trip']);
    c.togglePlace('religion');
    c.togglePlace('trip');
    await c.save();
    expect(saved[0].cardPlaces).toEqual(['religion']);
    expect(c.cardPlaces).toEqual(['religion']);
    c.togglePlace('religion');
    await c.save();
    expect(saved[1].cardPlaces).toEqual([]);
  });

  it('does not save an idea number out of range and says which', async () => {
    const c = TestBed.runInInjectionContext(() => new TogetherSettingsComponent());
    c.ngOnInit();
    c.ideas!.earlyPayHours = '0';
    await c.save();
    expect(saved).toEqual([]);
    expect(errors[0]).toContain('خصم زيادة لو حجزوا بدري');
    expect(errors[0]).toContain('1-336');
  });

  it('analytics: asks for the last 30 days, formats pounds and labels, and keeps the «جديد» count', () => {
    const c = TestBed.runInInjectionContext(() => new TogetherAnalyticsComponent());
    c.ngOnInit();
    expect(asked.length).toBe(1);
    const from = new Date(asked[0].from + 'T00:00:00');
    const to = new Date(asked[0].to + 'T00:00:00');
    expect(Math.round((to.getTime() - from.getTime()) / 86400000)).toBe(29);
    expect(c.egp(168000)).toBe('168,000 ج');
    expect(c.typeLabel('trip')).toBe('رحلات');
    expect(c.ideaLabel('early')).toBe('حجز بدري');
    expect(c.funnel.map((s) => s.share)).toEqual(['100%', '62.5%', '25%']);
    expect(c.minus.reduce((a, m) => a + m.value, 0)).toBe(4900);
    c.metric = 'revenue';
    expect(c.dayValues).toEqual([2800, 0]);
    expect(c.dayLabels).toEqual(['5/12', '6/12']);
    expect(api.newCompanies()).toBe(1);
  });

  it('company requests: filters by status and saves the status and the team note', async () => {
    const c = TestBed.runInInjectionContext(() => new TogetherCompaniesComponent());
    c.ngOnInit();
    expect(c.rows!.length).toBe(2);
    expect(api.newCompanies()).toBe(1);
    const r = c.rows![0];
    expect(c.changed(r)).toBeFalse();
    c.d(r).status = 'contacted';
    c.d(r).staffNote = '  هنكلمهم الأحد  ';
    expect(c.changed(r)).toBeTrue();
    await c.save(r);
    expect(updates).toEqual([{ id: 1, body: { status: 'contacted', staffNote: 'هنكلمهم الأحد' } }]);
    expect(c.rows![0].status).toBe('contacted');
    expect(api.newCompanies()).toBe(0);

    c.status = 'new';
    companyRows = [req({ id: 3 })];
    c.load();
    expect(c.rows!.map((x) => x.id)).toEqual([3]);
  });
});
