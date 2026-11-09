import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from 'src/environments/environment';
import { SKIP_SPINNER } from '../interceptors/http.interceptor';
import { APIs } from '../model/helpers';

// The support chat inbox (backend: api/staff/support-chat; docs/mobile-api/21-support-chat.md in the backend repo).

export interface SupportItem {
  type: 'trip' | 'picnic' | 'religion' | string;
  id: number;
  name?: string | null;
  imageUrl?: string | null;
}

export interface SupportPerson {
  id: number;
  name: string;
  phone?: string | null;
  email?: string | null;
  imageUrl?: string | null;
}

export interface SupportRow {
  id: number;
  status: 'open' | 'closed';
  customer: SupportPerson;
  assignedTo?: SupportPerson | null;
  lastMessagePreview?: string | null;
  lastMessageAt: string;
  lastMessageSender?: 'customer' | 'staff' | null;
  unreadCount: number;
  item?: SupportItem | null;
  createdAt?: string;
  closedAt?: string | null;
}

export interface SupportMessage {
  id: number;
  sender: 'customer' | 'staff';
  senderName?: string | null;
  text?: string | null;
  imageUrl?: string | null;
  item?: SupportItem | null;
  createdAt: string;
  readAt?: string | null;
}

export interface SupportMessagesPage {
  conversationId: number | null;
  status: 'open' | 'closed' | null;
  messages: SupportMessage[];
  hasOlder: boolean;
}

export interface SupportInboxPage {
  pageIndex: number;
  pageSize: number;
  itemsCount: number;
  hasNextPage: boolean;
  data: SupportRow[];
}

export interface SupportCounts {
  unread: number;
  open: number;
  mine: number;
}

export type SupportTab = 'open' | 'mine' | 'unassigned' | 'closed';

/** The 2 permissions of the page. */
export const SUPPORT_CHAT_VIEW = 'Permissions.SupportChat.View';
export const SUPPORT_CHAT_REPLY = 'Permissions.SupportChat.Reply';

@Injectable({ providedIn: 'root' })
export class SupportChatService {
  private readonly http = inject(HttpClient);
  private readonly endPoints = APIs.SupportChat;

  /** The page polls and shows its own loading states: no full-screen spinner. */
  private readonly quiet = { context: new HttpContext().set(SKIP_SPINNER, true) };

  private url(path: string): string {
    return environment.apiUrl + path;
  }

  /** The ApiResponse's data. */
  private data<T>(source: Observable<any>): Observable<T> {
    return source.pipe(map((res) => res?.data as T));
  }

  private params(q: Record<string, string | number | null | undefined>): HttpParams {
    let p = new HttpParams();
    for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined && v !== '') p = p.set(k, String(v));
    return p;
  }

  inbox(tab: SupportTab, q: string, pageIndex: number, pageSize = 20): Observable<SupportInboxPage> {
    const status = tab === 'closed' ? 'closed' : 'open';
    const assigned = tab === 'mine' || tab === 'unassigned' ? tab : null;
    return this.data<any>(
      this.http.get(this.url(this.endPoints.conversations), { ...this.quiet, params: this.params({ status, assigned, q, pageIndex, pageSize }) })
    ).pipe(
      map((d) => ({
        pageIndex: d?.pageIndex ?? 1,
        pageSize: d?.pageSize ?? pageSize,
        itemsCount: d?.itemsCount ?? 0,
        hasNextPage: !!d?.hasNextPage,
        data: Array.isArray(d?.data) ? d.data : []
      }))
    );
  }

  counts(): Observable<SupportCounts> {
    return this.data(this.http.get(this.url(this.endPoints.counts), this.quiet));
  }

  conversation(id: number): Observable<SupportRow> {
    return this.data(this.http.get(this.url(`${this.endPoints.conversations}/${id}`), this.quiet));
  }

  messages(id: number, o: { beforeId?: number; afterId?: number; pageSize?: number } = {}): Observable<SupportMessagesPage> {
    return this.data(
      this.http.get(this.url(`${this.endPoints.conversations}/${id}/messages`), { ...this.quiet, params: this.params({ pageSize: 30, ...o }) })
    );
  }

  markRead(id: number): Observable<number> {
    return this.data(this.http.post(this.url(`${this.endPoints.conversations}/${id}/read`), {}, this.quiet));
  }

  reply(id: number, text: string | null, file: File | null): Observable<SupportMessage> {
    const form = new FormData();
    if (text) form.append('text', text);
    if (file) form.append('file', file, file.name);
    return this.data(this.http.post(this.url(`${this.endPoints.conversations}/${id}/messages`), form, this.quiet));
  }

  close(id: number): Observable<SupportRow> {
    return this.data(this.http.post(this.url(`${this.endPoints.conversations}/${id}/close`), {}, this.quiet));
  }

  assign(id: number, userId: number | null): Observable<SupportRow> {
    return this.data(this.http.post(this.url(`${this.endPoints.conversations}/${id}/assign`), { userId }, this.quiet));
  }

  agents(): Observable<SupportPerson[]> {
    return this.data(this.http.get(this.url(this.endPoints.agents), this.quiet));
  }

  /** Images come back relative (/images/SupportChat/x.jpg) and live with the other images. */
  static imageUrl(url: string | null | undefined): string | null {
    if (!url) return null;
    if (/^(https?:)?\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
    const base = (environment.imgUrl || '').replace(/\/+$/, '');
    return `${base}/${url.replace(/^\/+/, '')}`;
  }

  /** The server's message of a failed call ({ message } of ApiResponse), or a general one. */
  static errorText(err: any): string {
    const body = err?.error ?? {};
    if (err?.status === 0) return 'مفيش اتصال بالسيرفر، جرّب تاني';
    if (err?.status === 403 || body?.status === 401) return 'مالكش صلاحية تعمل ده';
    return body.message || body.Message || 'حصلت مشكلة، جرّب تاني';
  }

  /** The dashboard page of an item card: the trip, the outing or the Hajj/Umrah package. */
  static itemLink(item: SupportItem | null | undefined): any[] | null {
    if (!item) return null;
    const path = { trip: '/travel-details', picnic: '/outing-details', religion: '/details-manasik' }[item.type];
    return path ? [path, item.id] : null;
  }

  /** The label key of an item type. */
  static itemTypeKey(type: string | null | undefined): string {
    return type === 'picnic' ? 'SUPPORT.itemOuting' : type === 'religion' ? 'SUPPORT.itemUmrah' : 'SUPPORT.itemTrip';
  }
}
