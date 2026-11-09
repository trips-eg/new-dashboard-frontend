import { Component, ElementRef, OnDestroy, OnInit, ViewChild, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Subscription, firstValueFrom } from 'rxjs';
import { SubHeaderComponent } from 'src/app/shared/components/sub-header/sub-header.component';
import {
  SUPPORT_CHAT_REPLY,
  SupportChatService,
  SupportCounts,
  SupportItem,
  SupportMessage,
  SupportPerson,
  SupportRow,
  SupportTab
} from 'src/app/shared/services/support-chat.service';
import { ConfigureService } from 'src/app/theme/shared/services/configure.service';

/** How often the page asks for news while it is visible (the backend has no socket). */
export const SUPPORT_POLL = { inboxMs: 15_000, messagesMs: 5_000 };
export const SUPPORT_MAX_PHOTO = 5 * 1024 * 1024;

/**
 * الدعم / الشات: the customers' chats from the app. The inbox (unread first) and the open conversation side by side;
 * one at a time below 992px. The open conversation is ?c={id}. Permissions.SupportChat.View reads; .Reply answers,
 * assigns and closes.
 */
@Component({
  selector: 'app-support-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, TranslateModule, SubHeaderComponent],
  templateUrl: './support-chat.component.html',
  styleUrls: ['./support-chat.component.scss']
})
export class SupportChatComponent implements OnInit, OnDestroy {
  private readonly api = inject(SupportChatService);
  private readonly config = inject(ConfigureService);
  private readonly toast = inject(ToastrService);
  private readonly translate = inject(TranslateService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  @ViewChild('scroller') scroller?: ElementRef<HTMLElement>;

  readonly imageUrl = SupportChatService.imageUrl;
  readonly itemLink = SupportChatService.itemLink;
  readonly itemTypeKey = SupportChatService.itemTypeKey;
  readonly tabs: { key: SupportTab; label: string }[] = [
    { key: 'open', label: 'SUPPORT.tabOpen' },
    { key: 'mine', label: 'SUPPORT.tabMine' },
    { key: 'unassigned', label: 'SUPPORT.tabUnassigned' },
    { key: 'closed', label: 'SUPPORT.tabClosed' }
  ];

  tab: SupportTab = 'open';
  q = '';
  rows: SupportRow[] = [];
  pageIndex = 1;
  hasMore = false;
  counts: SupportCounts | null = null;
  inboxLoading = false;
  inboxError: string | null = null;

  openId: number | null = null;
  current: SupportRow | null = null;
  messages: SupportMessage[] = [];
  hasOlder = false;
  messagesLoading = false;
  olderLoading = false;
  messagesError: string | null = null;
  agents: SupportPerson[] = [];

  text = '';
  file: File | null = null;
  busy = false;

  private atBottom = true;
  private searchTimer: any;
  private timers: any[] = [];
  private subs: Subscription[] = [];
  private polling = false;

  get canReply(): boolean {
    return (this.config.userPermissions() || []).includes(SUPPORT_CHAT_REPLY);
  }

  count(tab: SupportTab): number | null {
    if (!this.counts) return null;
    return tab === 'open' ? this.counts.open : tab === 'mine' ? this.counts.mine : null;
  }

  ngOnInit(): void {
    this.subs.push(
      this.route.queryParamMap.subscribe((p) => {
        const id = Number(p.get('c'));
        if (id > 0 && id !== this.openId) this.load(id);
        if (!(id > 0)) this.reset();
      })
    );
    this.reloadInbox();
    if (this.canReply) this.api.agents().subscribe({ next: (a) => (this.agents = a ?? []), error: () => (this.agents = []) });
    this.timers.push(setInterval(() => this.visible() && this.refreshInbox(), SUPPORT_POLL.inboxMs));
    this.timers.push(setInterval(() => this.visible() && this.poll(), SUPPORT_POLL.messagesMs));
  }

  ngOnDestroy(): void {
    this.timers.forEach((t) => clearInterval(t));
    this.subs.forEach((s) => s.unsubscribe());
    clearTimeout(this.searchTimer);
  }

  byId(_: number, x: { id: number }): number {
    return x.id;
  }

  private visible(): boolean {
    return typeof document === 'undefined' || document.visibilityState !== 'hidden';
  }

  private tr(key: string): string {
    return this.translate.instant(key);
  }

  // ---------------- inbox ----------------

  setTab(tab: SupportTab): void {
    if (tab === this.tab) return;
    this.tab = tab;
    this.reloadInbox();
  }

  search(q: string): void {
    this.q = q;
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.reloadInbox(), 350);
  }

  reloadInbox(): void {
    this.pageIndex = 1;
    this.fetchInbox(true);
  }

  loadMore(): void {
    this.pageIndex++;
    this.fetchInbox(false);
  }

  /** The polling refresh: the rows already shown, in place, without a spinner. */
  refreshInbox(): void {
    this.api.counts().subscribe({ next: (c) => (this.counts = c), error: () => {} });
    this.api.inbox(this.tab, this.q, 1, Math.max(20, this.rows.length)).subscribe({
      next: (page) => {
        this.rows = page.data;
        this.hasMore = page.hasNextPage;
      },
      error: () => {}
    });
  }

  private fetchInbox(replace: boolean): void {
    this.inboxLoading = true;
    this.inboxError = null;
    this.api.counts().subscribe({ next: (c) => (this.counts = c), error: () => {} });
    this.api.inbox(this.tab, this.q, this.pageIndex).subscribe({
      next: (page) => {
        const seen = new Set(this.rows.map((r) => r.id));
        this.rows = replace ? page.data : [...this.rows, ...page.data.filter((r) => !seen.has(r.id))];
        this.hasMore = page.hasNextPage;
        this.inboxLoading = false;
      },
      error: (e) => {
        this.inboxError = SupportChatService.errorText(e);
        this.inboxLoading = false;
      }
    });
  }

  // ---------------- conversation ----------------

  open(id: number): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { c: id } });
  }

  closePane(): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: {} });
  }

  private reset(): void {
    this.openId = null;
    this.current = null;
    this.messages = [];
    this.hasOlder = false;
    this.text = '';
    this.file = null;
  }

  load(id: number): void {
    this.reset();
    this.openId = id;
    this.messagesLoading = true;
    this.messagesError = null;
    this.api.conversation(id).subscribe({
      next: (c) => this.openId === id && (this.current = c),
      error: (e) => (this.messagesError = SupportChatService.errorText(e))
    });
    this.api.messages(id).subscribe({
      next: (page) => {
        if (this.openId !== id) return;
        this.messages = page.messages ?? [];
        this.hasOlder = page.hasOlder;
        this.messagesLoading = false;
        this.scrollToEnd();
        this.read(id);
      },
      error: (e) => {
        this.messagesError = SupportChatService.errorText(e);
        this.messagesLoading = false;
      }
    });
  }

  /** Staff saw the customer's messages: the row's badge goes. */
  private read(id: number): void {
    const row = this.rows.find((r) => r.id === id);
    if (!(row?.unreadCount ?? 0) && !this.messages.some((m) => m.sender === 'customer' && !m.readAt)) return;
    this.api.markRead(id).subscribe({
      next: () => {
        if (row) row.unreadCount = 0;
        if (this.current) this.current.unreadCount = 0;
        this.api.counts().subscribe({ next: (c) => (this.counts = c), error: () => {} });
      },
      error: () => {}
    });
  }

  /** New messages after the last one shown, the conversation's state, and the read ticks of ours. */
  async poll(): Promise<void> {
    const id = this.openId;
    if (!id || this.polling || this.messagesLoading) return;
    this.polling = true;
    try {
      const last = this.messages[this.messages.length - 1]?.id;
      const page = await firstValueFrom(this.api.messages(id, last ? { afterId: last, pageSize: 50 } : {}));
      if (this.openId !== id) return;
      const known = new Set(this.messages.map((m) => m.id));
      const fresh = (page.messages ?? []).filter((m) => !known.has(m.id));
      if (fresh.length) {
        this.messages = [...this.messages, ...fresh];
        if (this.atBottom) this.scrollToEnd();
        if (fresh.some((m) => m.sender === 'customer')) this.api.markRead(id).subscribe({ error: () => {} });
      }
      const c = await firstValueFrom(this.api.conversation(id));
      if (this.openId === id) this.current = c;
      if (this.messages.some((m) => m.sender === 'staff' && !m.readAt)) {
        const tail = await firstValueFrom(this.api.messages(id, { pageSize: Math.min(50, this.messages.length) }));
        const readAt = new Map((tail.messages ?? []).map((m) => [m.id, m.readAt]));
        this.messages = this.messages.map((m) => (!m.readAt && readAt.get(m.id) ? { ...m, readAt: readAt.get(m.id) } : m));
      }
    } catch {
      // the next tick tries again
    } finally {
      this.polling = false;
    }
  }

  loadOlder(): void {
    const id = this.openId;
    const first = this.messages[0]?.id;
    if (!id || !first) return;
    this.olderLoading = true;
    const el = this.scroller?.nativeElement;
    const fromBottom = el ? el.scrollHeight - el.scrollTop : 0;
    this.api.messages(id, { beforeId: first }).subscribe({
      next: (page) => {
        this.messages = [...(page.messages ?? []), ...this.messages];
        this.hasOlder = page.hasOlder;
        this.olderLoading = false;
        // the message that was on top stays in place
        setTimeout(() => el && (el.scrollTop = el.scrollHeight - fromBottom));
      },
      error: (e) => {
        this.olderLoading = false;
        this.toast.error(SupportChatService.errorText(e));
      }
    });
  }

  onScroll(): void {
    const el = this.scroller?.nativeElement;
    if (el) this.atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  }

  private scrollToEnd(): void {
    setTimeout(() => {
      const el = this.scroller?.nativeElement;
      if (el) el.scrollTop = el.scrollHeight;
      this.atBottom = true;
    });
  }

  // ---------------- reply, assign, close ----------------

  pick(event: Event): void {
    const input = event.target as HTMLInputElement;
    const f = input.files?.[0] ?? null;
    input.value = '';
    if (!f) return;
    if (f.size > SUPPORT_MAX_PHOTO) {
      this.toast.error(this.tr('SUPPORT.photoTooBig'));
      return;
    }
    this.file = f;
  }

  /** Enter sends, Shift+Enter is a new line. */
  enter(event: KeyboardEvent): void {
    if (event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.send();
  }

  get canSend(): boolean {
    return !this.busy && (!!this.text.trim() || !!this.file);
  }

  send(): void {
    const id = this.openId;
    const text = this.text.trim();
    if (!id || !this.canSend) return;
    this.busy = true;
    this.api.reply(id, text || null, this.file).subscribe({
      next: (m) => {
        if (this.openId === id && m && !this.messages.some((x) => x.id === m.id)) this.messages = [...this.messages, m];
        this.text = '';
        this.file = null;
        this.busy = false;
        this.scrollToEnd();
        this.api.conversation(id).subscribe({ next: (c) => (this.current = c), error: () => {} });
        this.refreshInbox();
      },
      error: (e) => {
        this.busy = false;
        this.toast.error(SupportChatService.errorText(e));
      }
    });
  }

  assign(userId: number | null): void {
    const id = this.openId;
    if (!id) return;
    this.busy = true;
    this.api.assign(id, userId).subscribe({
      next: (c) => {
        this.current = c;
        this.busy = false;
        this.toast.success(this.tr('SUPPORT.assigned'));
        this.refreshInbox();
      },
      error: (e) => {
        this.busy = false;
        this.toast.error(SupportChatService.errorText(e));
      }
    });
  }

  close(): void {
    const id = this.openId;
    if (!id) return;
    this.busy = true;
    this.api.close(id).subscribe({
      next: (c) => {
        this.current = c;
        this.busy = false;
        this.toast.success(this.tr('SUPPORT.closedDone'));
        this.refreshInbox();
      },
      error: (e) => {
        this.busy = false;
        this.toast.error(SupportChatService.errorText(e));
      }
    });
  }

  initials(name: string | null | undefined): string {
    const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
    return parts.length ? parts.slice(0, 2).map((p) => p[0]).join('') : '؟';
  }

  itemName(item: SupportItem): string {
    return item.name || '#' + item.id;
  }
}
