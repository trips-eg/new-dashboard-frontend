import { HttpBackend, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { ConfigureService } from './configure.service';

describe('ConfigureService.refreshSession', () => {
  function service(answer: () => any) {
    spyOn(localStorage, 'getItem').and.callFake((k: string) =>
      k === 'user' ? JSON.stringify({ username: 'a', refreshToken: 'r' }) : null
    );
    spyOn(sessionStorage, 'getItem').and.returnValue(null);
    spyOn(localStorage, 'removeItem');
    return new ConfigureService({} as any, { get: (t: unknown) => (t === HttpBackend ? { handle: answer } : null) } as any);
  }
  const run = (s: ConfigureService) => {
    let out: unknown = 'nothing';
    s.refreshSession().subscribe({ next: (v) => (out = v), error: (e) => (out = `failed ${e.status}`) });
    return out;
  };

  it('fails when the server was not reached or broke, so nobody is signed out for it', () => {
    expect(run(service(() => throwError(() => new HttpErrorResponse({ status: 0 }))))).toBe('failed 0');
  });
  it('is null when the server refuses the session', () => {
    expect(run(service(() => throwError(() => new HttpErrorResponse({ status: 401 }))))).toBeNull();
  });
  it('is null when the answer has no token', () => {
    expect(run(service(() => of(new HttpResponse({ status: 200, body: { success: false } }))))).toBeNull();
  });
});
