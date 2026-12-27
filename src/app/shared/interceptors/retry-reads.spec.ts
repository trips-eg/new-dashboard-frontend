import { HttpErrorResponse, HttpHandler, HttpRequest, HttpResponse } from '@angular/common/http';
import { defer, of, throwError } from 'rxjs';
import { HttpInterceptorInterceptor } from './http.interceptor';

// 27 Dec 2026: what the Partners app got for a weak line, in the dashboard too
describe('requests on a weak line', () => {
  let token: string | null;
  let config: any;
  const tick = (ms: number) => jasmine.clock().tick(ms);
  afterEach(() => jasmine.clock().uninstall());
  beforeEach(() => {
    jasmine.clock().install();
    token = 'jwt';
    config = { UserToken: () => token, refreshSession: () => of(null), Logout: jasmine.createSpy('logout') };
  });

  function send(req: HttpRequest<any>, answer: (n: number) => number) {
    const interceptor = new HttpInterceptorInterceptor(
      config,
      { currentLang: 'ar' } as any,
      {} as any,
      { show: () => {}, hide: () => {} } as any,
      {} as any
    );
    const out = { sent: 0, status: -1, error: -1 };
    const handler: HttpHandler = {
      // As HttpClient does: every subscription is a request
      handle: () =>
        defer(() => {
          const status = answer(++out.sent);
          return status === 200 ? of(new HttpResponse({ status })) : throwError(() => new HttpErrorResponse({ status }));
        })
    };
    interceptor.intercept(req, handler).subscribe({ next: (e: any) => (out.status = e.status), error: (e) => (out.error = e.status) });
    return out;
  }
  const get = (url: string) => new HttpRequest('GET', `https://web-api.trips.eg${url}`);
  const post = (url: string, body: any = {}) => new HttpRequest('POST', `https://web-api.trips.eg${url}`, body);

  it('a read is sent again by itself, up to twice', () => {
    const r = send(get('/api/staff/analytics/overview'), (n) => (n < 3 ? 0 : 200));
    tick(2000);
    expect(r).toEqual({ sent: 3, status: 200, error: -1 });
    const never = send(get('/api/staff/analytics/overview'), () => 0);
    tick(5000);
    expect(never).toEqual({ sent: 3, status: -1, error: 0 });
  });

  it('lists read with a POST too; a save, a payment or a file is sent once', () => {
    const sent = (req: HttpRequest<any>) => {
      const r = send(req, () => 0);
      tick(5000);
      return r.sent;
    };
    expect(sent(post('/api/staff/bookings/list'))).toBe(3);
    expect(sent(post('/api/staff/lists/scan-history'))).toBe(3);
    expect(sent(post('/api/Dashboard/GetAccountTripInfo/'))).toBe(3);
    expect(sent(post('/api/staff/bookings/5/confirm'))).toBe(1);
    expect(sent(post('/api/staff/filters/bookings/saved'))).toBe(1);
    expect(sent(post('/api/staff/lists/x', new FormData()))).toBe(1);
    expect(sent(new HttpRequest('PUT', '/api/staff/x', {}))).toBe(1);
    expect(sent(new HttpRequest('DELETE', '/api/staff/x'))).toBe(1);
  });

  it('the GETs that change something are sent once', () => {
    for (const url of [
      '/api/OutingBooking/UseTicketSerialNumber?id=5',
      '/api/Companies/BlockUnBlockCompany/',
      '/api/Outings/BlockUnBlockOutings?id=5',
      '/api/Email/SendEmail/'
    ]) {
      const r = send(get(url), () => 0);
      tick(5000);
      expect(r.sent).withContext(url).toBe(1);
    }
  });

  it('a restarting server is asked again, a refusal is not', () => {
    const restarting = send(get('/api/x'), (n) => (n === 1 ? 502 : 200));
    const refused = send(get('/api/x'), () => 403);
    const broken = send(get('/api/x'), () => 500);
    tick(5000);
    expect([restarting.sent, refused.sent, broken.sent]).toEqual([2, 1, 1]);
  });

  it('is not sent again after signing out', () => {
    const r = send(get('/api/x'), () => 0);
    token = null;
    tick(5000);
    expect(r.sent).toBe(1);
  });

  it('a renewal that never reached the server signs nobody out', () => {
    config.refreshSession = () => throwError(() => new HttpErrorResponse({ status: 0 }));
    const r = send(get('/api/x'), () => 401);
    expect(r.error).toBe(0);
    expect(config.Logout).not.toHaveBeenCalled();
  });
});
