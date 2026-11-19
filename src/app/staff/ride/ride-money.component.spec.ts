import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { of } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { RideApi, StaffDriverRow, TICKET_ACTION, TicketView } from './ride-api';
import { RideMoneyComponent, RideSupportComponent, lastWeek } from './ride-money.component';

function setup(api: Partial<RideApi>, asked: (string | null)[] = [], confirms: boolean[] = []) {
  const shown: string[] = [];
  TestBed.configureTestingModule({
    imports: [TranslateModule.forRoot()],
    providers: [
      provideRouter([]),
      { provide: RideApi, useValue: api },
      { provide: StaffSession, useValue: { can: () => true } },
      { provide: StaffDialogs, useValue: { ask: async () => asked.shift() ?? null, confirm: async () => confirms.shift() ?? false } },
      { provide: ToastrService, useValue: { error: (m: string) => shown.push('error:' + m), success: (m: string) => shown.push('done:' + m) } }
    ]
  });
  return shown;
}

const ticket = (id: number, actions: TicketView['actions'] = []): TicketView => ({
  id,
  rideId: 9,
  type: 'Fare',
  source: 'app',
  status: 'New',
  text: 'السواق خد أكتر من السعر',
  dueAt: '2026-11-20T10:00:00Z',
  overdue: false,
  actions
});

describe('TRIPS Ride support and money', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('last week runs Saturday to Friday', () => {
    // Thursday 19 Nov 2026
    expect(lastWeek(new Date(2026, 10, 19))).toEqual({ from: '2026-11-07', to: '2026-11-13' });
    // On a Saturday, the week that just ended
    expect(lastWeek(new Date(2026, 10, 21))).toEqual({ from: '2026-11-14', to: '2026-11-20' });
  });

  it('support: lists the refunds waiting for approval and approves one after confirming', async () => {
    const approved: number[] = [];
    setup(
      {
        tickets: () => of([ticket(1, [{ id: 77, kind: 'refund', amount: 300, text: 'رجوع الفرق', approved: false, createdAt: '2026-11-19T09:00:00Z' }]), ticket(2)]),
        approveRefund: (id: number) => (approved.push(id), of(ticket(1)))
      } as unknown as Partial<RideApi>,
      [],
      [false, true]
    );
    const f = TestBed.createComponent(RideSupportComponent);
    f.detectChanges();
    await f.whenStable();
    const c = f.componentInstance;
    expect(c.pendingRefunds().map((p) => p.action.id)).toEqual([77]);
    await c.approve(c.pendingRefunds()[0].action); // said no
    await c.approve(c.pendingRefunds()[0].action);
    expect(approved).toEqual([77]);
  });

  it('support: a refund needs an amount, a reply needs text, and both reach the server with the right kind', async () => {
    const sent: unknown[] = [];
    const shown = setup({
      tickets: () => of([ticket(1)]),
      ticketAction: (id: number, kind: number, text: string | null, amount: number | null) => (sent.push([id, kind, text, amount]), of(ticket(1)))
    } as unknown as Partial<RideApi>);
    const f = TestBed.createComponent(RideSupportComponent);
    f.detectChanges();
    await f.whenStable();
    const c = f.componentInstance;
    c.open(c.tickets[0]);
    c.kind = TICKET_ACTION.refund;
    await c.send(c.tickets[0]);
    expect(sent).toEqual([]);
    c.amount = 250;
    c.note = 'رجوع الفرق';
    await c.send(c.tickets[0]);
    c.kind = TICKET_ACTION.reply;
    c.note = '  ';
    await c.send(c.tickets[0]);
    c.note = 'رجّعنالك الفرق في المحفظة';
    await c.send(c.tickets[0]);
    expect(sent).toEqual([
      [1, 3, 'رجوع الفرق', 250],
      [1, 2, 'رجّعنالك الفرق في المحفظة', null]
    ]);
    expect(shown.filter((s) => s.startsWith('error')).length).toBe(2);
  });

  it('money: drivers holding cash, the biggest first; a deposit goes with its method and reference', async () => {
    const row = (id: number, cash: number) => ({ id, userId: id, name: 'سواق ' + id, kind: 'partner', status: 'Active', homeZoneId: 1, ratingAvg: 4.8, ratingCount: 10, acceptRate7d: 90, cancelRate7d: 2, cashOwed: cash, online: true }) as StaffDriverRow;
    const deposits: unknown[] = [];
    setup({
      drivers: () => of({ number: 1, pageSize: 50, total: 3, items: [row(1, 0), row(2, 420), row(3, 1650)] }),
      deposit: (id: number, amount: number, method: number, ref: string | null) => (deposits.push([id, amount, method, ref]), of({}))
    } as unknown as Partial<RideApi>);
    const f = TestBed.createComponent(RideMoneyComponent);
    f.detectChanges();
    await f.whenStable();
    const c = f.componentInstance;
    expect(c.holding.map((d) => d.id)).toEqual([3, 2]);
    c.openDeposit(c.holding[0]);
    expect(c.depositAmount).toBe(1650);
    c.depositMethod = 2;
    c.depositRef = 'IP-55821';
    await c.deposit();
    expect(deposits).toEqual([[3, 1650, 2, 'IP-55821']]);
  });

  it('money: working out a week needs from before to', async () => {
    const runs: unknown[] = [];
    const shown = setup({
      drivers: () => of({ number: 1, pageSize: 50, total: 0, items: [] }),
      settlements: () => of([]),
      runSettlements: (from: string, to: string) => (runs.push([from, to]), of({}))
    } as unknown as Partial<RideApi>);
    const f = TestBed.createComponent(RideMoneyComponent);
    f.detectChanges();
    await f.whenStable();
    const c = f.componentInstance;
    c.from = '2026-11-14';
    c.to = '2026-11-07';
    await c.run();
    expect(runs).toEqual([]);
    expect(shown.some((s) => s.startsWith('error'))).toBeTrue();
    c.from = '2026-11-07';
    c.to = '2026-11-13';
    await c.run();
    expect(runs).toEqual([['2026-11-07', '2026-11-13']]);
  });
});
