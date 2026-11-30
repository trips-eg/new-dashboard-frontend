import { HttpErrorResponse, HttpHandler, HttpHeaders, HttpRequest, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { HttpInterceptorInterceptor } from './http.interceptor';

describe('HttpInterceptorInterceptor', () => {
  it('sends API calls past the service worker so an unreachable server is not reported as a 504', () => {
    const interceptor = new HttpInterceptorInterceptor(
      { UserToken: () => null } as any,
      { currentLang: 'ar' } as any,
      {} as any,
      { show: () => {}, hide: () => {} } as any,
      {} as any
    );
    const seen: (string | null)[] = [];
    const handler: HttpHandler = {
      handle: (request) => {
        seen.push(request.headers.get('ngsw-bypass'));
        return of(new HttpResponse({ status: 200 }));
      }
    };
    interceptor.intercept(new HttpRequest('GET', 'https://web-api.trips.eg/api/staff/support-chat/counts'), handler).subscribe();
    interceptor.intercept(new HttpRequest('GET', '/assets/i18n/ar.json'), handler).subscribe();
    expect(seen).toEqual(['true', null]);
  });
  it('attaches a Bearer token to both protected customer dashboard endpoints', () => {
    const interceptor = new HttpInterceptorInterceptor(
      { UserToken: () => 'dashboard-jwt' } as any,
      { currentLang: 'en' } as any,
      {} as any,
      { show: () => {}, hide: () => {} } as any,
      {} as any
    );
    const headers: (string | null)[] = [];
    const handler: HttpHandler = {
      handle: (request) => {
        headers.push(request.headers.get('Authorization'));
        return of(new HttpResponse({ status: 200 }));
      }
    };
    for (const endpoint of ['GetCustomerAnalytics', 'GetCustomersByAnalyticsType']) {
      interceptor.intercept(new HttpRequest('POST', `/api/Dashboard/${endpoint}/`, {}), handler).subscribe();
    }
    expect(headers).toEqual(['Bearer dashboard-jwt', 'Bearer dashboard-jwt']);
  });
  it('sends the token once: no second "token" header, even when a caller set one', () => {
    const interceptor = new HttpInterceptorInterceptor(
      { UserToken: () => 'big-jwt' } as any,
      { currentLang: 'en' } as any,
      {} as any,
      { show: () => {}, hide: () => {} } as any,
      {} as any
    );
    const sent: { auth: string | null; token: string | null }[] = [];
    const handler: HttpHandler = {
      handle: (request) => {
        sent.push({ auth: request.headers.get('Authorization'), token: request.headers.get('token') });
        return of(new HttpResponse({ status: 200 }));
      }
    };
    interceptor.intercept(new HttpRequest('GET', '/api/staff/home'), handler).subscribe();
    const withOld = new HttpRequest('GET', '/api/Room/GetAllRooms', { headers: new HttpHeaders({ token: 'big-jwt' }) });
    interceptor.intercept(withOld, handler).subscribe();
    expect(sent).toEqual([
      { auth: 'Bearer big-jwt', token: null },
      { auth: 'Bearer big-jwt', token: null }
    ]);
  });
  it('preserves the backend status and body for feature-level handling', () => {
    const config = { UserToken: () => null } as any;
    const translation = { currentLang: 'en' } as any;
    const spinner = { show: jasmine.createSpy('show'), hide: jasmine.createSpy('hide') } as any;
    const interceptor = new HttpInterceptorInterceptor(config, translation, {} as any, spinner, {} as any);
    const failure = new HttpErrorResponse({ status: 403, error: { message: 'Forbidden' } });
    const handler: HttpHandler = { handle: () => throwError(() => failure) };

    interceptor.intercept(new HttpRequest('GET', '/api/TripStar/GetAllTripStars/'), handler).subscribe({
      error: (error: HttpErrorResponse) => {
        expect(error.status).toBe(403);
        expect(error.error.message).toBe('Forbidden');
      }
    });
    expect(spinner.hide).toHaveBeenCalled();
  });
  it('sends the documented TripStar language header while keeping other requests unchanged', () => {
    const config = { UserToken: () => 'jwt' } as any;
    const translation = { currentLang: 'ar' } as any;
    const interceptor = new HttpInterceptorInterceptor(
      config,
      translation,
      {} as any,
      { show: () => {}, hide: () => {} } as any,
      {} as any
    );
    const languages: string[] = [];
    const handler: HttpHandler = {
      handle: (request) => {
        languages.push(request.headers.get('Accept-Language') || '');
        return of(new HttpResponse({ status: 200 }));
      }
    };

    interceptor.intercept(new HttpRequest('GET', '/api/TripStar/GetAllTripStars/'), handler).subscribe();
    interceptor.intercept(new HttpRequest('GET', '/api/Room/GetAllRooms'), handler).subscribe();
    expect(languages).toEqual(['ar-EG', 'ar']);
  });
  it('renews an expired session once and sends the request again with the new token', () => {
    const config = { UserToken: () => 'old-jwt', refreshSession: jasmine.createSpy('refresh').and.returnValue(of('new-jwt')), Logout: jasmine.createSpy('logout') } as any;
    const interceptor = new HttpInterceptorInterceptor(config, { currentLang: 'en' } as any, {} as any, { show: () => {}, hide: () => {} } as any, {} as any);
    const sent: (string | null)[] = [];
    const handler: HttpHandler = {
      handle: (request) => {
        sent.push(request.headers.get('Authorization'));
        return sent.length === 1 ? throwError(() => new HttpErrorResponse({ status: 401 })) : of(new HttpResponse({ status: 200 }));
      }
    };
    let status = 0;
    interceptor.intercept(new HttpRequest('GET', '/api/staff/bookings'), handler).subscribe((e: any) => (status = e.status));
    expect(sent).toEqual(['Bearer old-jwt', 'Bearer new-jwt']);
    expect(status).toBe(200);
    expect(config.Logout).not.toHaveBeenCalled();
  });
  it('signs out when the session cannot be renewed', () => {
    const config = { UserToken: () => 'old-jwt', refreshSession: () => of(null), Logout: jasmine.createSpy('logout') } as any;
    const interceptor = new HttpInterceptorInterceptor(config, { currentLang: 'en' } as any, {} as any, { show: () => {}, hide: () => {} } as any, {} as any);
    const handler: HttpHandler = { handle: () => throwError(() => new HttpErrorResponse({ status: 401 })) };
    let failed = 0;
    interceptor.intercept(new HttpRequest('GET', '/api/staff/bookings'), handler).subscribe({ error: (e: HttpErrorResponse) => (failed = e.status) });
    expect(failed).toBe(401);
    expect(config.Logout).toHaveBeenCalled();
  });
});
