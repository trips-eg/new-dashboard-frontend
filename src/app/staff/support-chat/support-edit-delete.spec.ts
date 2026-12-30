import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router } from '@angular/router';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { NEVER, of, throwError } from 'rxjs';
import { StaffSession } from '../core/session';
import { StaffDialogs } from '../ui/dialogs';
import { StaffText } from '../ui/kit';
import { SupportChatApi, SupportChatComponent, SupportMessage, mergeSupportTail } from './support-chat.component';

/** 30 Dec 2026 (the owner: «زرار مسح» و«تعديل رسالة»): the team changes or deletes a message it sent in a support chat. */
describe('support chat: change and delete a message (30 Dec 2026)', () => {
  const msg = (id: number, text: string, x: Partial<SupportMessage> = {}): SupportMessage => ({ id, sender: 'staff', text, createdAt: '2026-12-30T13:14:00', ...x });
  let api: any, confirmed: boolean, asked: string | null, errors: unknown[], c: SupportChatComponent;

  beforeEach(() => {
    confirmed = true;
    asked = 'new';
    errors = [];
    api = {
      editMessage: jasmine.createSpy('edit').and.callFake((_: number, id: number, text: string) => of(msg(id, text, { isEdited: true }))),
      deleteMessage: jasmine.createSpy('delete').and.returnValue(of({ id: 12, lastMessagePreview: 'left' })),
      counts: () => NEVER,
      inbox: () => NEVER
    };
    TestBed.configureTestingModule({
      imports: [SupportChatComponent],
      schemas: [NO_ERRORS_SCHEMA],
      providers: [
        { provide: SupportChatApi, useValue: api },
        { provide: StaffSession, useValue: { can: () => true } },
        { provide: StaffText, useValue: { tr: (k: string) => k, showDone: () => undefined, showError: (e: unknown) => errors.push(e) } },
        { provide: StaffDialogs, useValue: { confirm: () => Promise.resolve(confirmed), ask: () => Promise.resolve(asked) } },
        { provide: ActivatedRoute, useValue: { queryParamMap: NEVER } },
        { provide: Router, useValue: {} }
      ]
    }).overrideComponent(SupportChatComponent, { set: { template: '', imports: [] } });
    c = TestBed.createComponent(SupportChatComponent).componentInstance;
    c.openId = 12;
    c.messages = [msg(1, 'a'), msg(2, 'b')];
  });

  it('changes the text in place', async () => {
    await c.editMessage(c.messages[0]);
    expect(api.editMessage).toHaveBeenCalledOnceWith(12, 1, 'new');
    expect(c.messages.map((m) => [m.text, !!m.isEdited])).toEqual([['new', true], ['b', false]]);
    expect(c.busy).toBeFalse();
  });

  it('sends nothing when it was cancelled or left as it was', async () => {
    asked = null;
    await c.editMessage(c.messages[0]);
    asked = 'a';
    await c.editMessage(c.messages[0]);
    confirmed = false;
    await c.deleteMessage(c.messages[0]);
    expect(api.editMessage).not.toHaveBeenCalled();
    expect(api.deleteMessage).not.toHaveBeenCalled();
    expect(c.messages.length).toBe(2);
  });

  it('takes the message out after the confirmation', async () => {
    await c.deleteMessage(c.messages[1]);
    expect(api.deleteMessage).toHaveBeenCalledOnceWith(12, 2);
    expect(c.messages.map((m) => m.id)).toEqual([1]);
    expect(c.current?.lastMessagePreview).toBe('left');
  });

  it('keeps the message and says why when the server refuses', async () => {
    api.deleteMessage.and.returnValue(throwError(() => 'no'));
    await c.deleteMessage(c.messages[1]);
    expect(c.messages.length).toBe(2);
    expect(errors).toEqual(['no']);
    expect(c.busy).toBeFalse();
  });

  it('follows what someone else changed or deleted, inside the page that was read only', () => {
    const shown = [msg(1, 'old'), msg(5, 'a'), msg(6, 'b'), msg(7, 'c'), msg(9, 'just sent')];
    const merged = mergeSupportTail(shown, [msg(5, 'a', { readAt: '2026-12-30T14:00:00' }), msg(7, 'c2', { isEdited: true })]);
    expect(merged.map((m) => [m.id, m.text])).toEqual([[1, 'old'], [5, 'a'], [7, 'c2'], [9, 'just sent']]);
    expect(merged[1].readAt).toBeTruthy();
    expect(mergeSupportTail(shown, [])).toBe(shown);
  });
});
