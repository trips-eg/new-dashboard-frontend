import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, NEVER, of } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { StaffText } from '../ui/kit';
import { SupportChatApi, SupportChatComponent } from './support-chat.component';

/** 2 Jan 2027 (the owner): a conversation an admin opened leaves «مستنية حد» until the customer writes again. */
describe('support chat: seen, it stops waiting for the team', () => {
  let c: SupportChatComponent, api: any, route: BehaviorSubject<any>;
  const row = (id: number) => ({ id, status: 'open', customer: {}, unreadCount: 0, needsHuman: true, handoverReason: 'asked' });

  beforeEach(() => {
    route = new BehaviorSubject(convertToParamMap({}));
    let waiting = 2;
    api = {
      counts: jasmine.createSpy('counts').and.callFake(() => of({ unread: 0, open: 9, mine: 0, needsHuman: waiting })),
      inbox: () => NEVER,
      agents: () => NEVER,
      aiSettings: () => NEVER,
      conversation: (id: number) => of(row(id)),
      // the assistant answered it: the customer's message is read already
      messages: (id: number) => of({ messages: [{ id: 1, sender: 'customer', text: 'a person?', createdAt: '2027-01-02T02:48:00', readAt: '2027-01-02T02:48:05' }], hasOlder: false, conversationId: id }),
      markRead: jasmine.createSpy('read').and.callFake(() => of(--waiting && 0))
    };
    TestBed.configureTestingModule({
      imports: [SupportChatComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: SupportChatApi, useValue: api },
        { provide: StaffSession, useValue: { can: () => false } },
        { provide: StaffText, useValue: { tr: (k: string) => k } },
        { provide: StaffDialogs, useValue: {} },
        { provide: ActivatedRoute, useValue: { queryParamMap: route } },
        { provide: Router, useValue: {} }
      ]
    }).overrideComponent(SupportChatComponent, { set: { template: '', imports: [] } });
    c = TestBed.createComponent(SupportChatComponent).componentInstance;
    c.ngOnInit();
    c.rows = [row(12), row(13)] as any;
  });

  afterEach(() => c.ngOnDestroy());

  it('leaves the waiting tab and its count when it is opened', () => {
    c.tab = 'human';
    route.next(convertToParamMap({ c: '12' }));
    expect(api.markRead).toHaveBeenCalledOnceWith(12);
    expect(c.rows.map((r) => r.id)).toEqual([13]);
    expect(c.counts?.needsHuman).toBe(1);
    expect(c.openId).toBe(12);
  });

  it('stays in the open tab, without the mark', () => {
    c.tab = 'open';
    route.next(convertToParamMap({ c: '12' }));
    expect(c.rows.map((r) => [r.id, r.needsHuman])).toEqual([[12, false], [13, true]]);
  });
});
