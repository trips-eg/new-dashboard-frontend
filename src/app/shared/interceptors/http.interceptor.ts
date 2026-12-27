import { Injectable } from '@angular/core';
import { HttpRequest, HttpHandler, HttpEvent, HttpInterceptor, HttpErrorResponse } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { catchError, finalize, switchMap } from 'rxjs/operators';
import { ConfigureService } from '../../theme/shared/services/configure.service';
import { TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { NgxSpinnerService } from 'ngx-spinner'; // Import NgxSpinnerService
import { Router } from '@angular/router';
import { retryReads } from './retry-reads';
import { MARKET_HEADER, storedMarket } from 'src/app/staff/core/market-store';

/** Header a request sets to skip the full-screen spinner; removed before the request leaves. */
export const SKIP_SPINNER = 'X-Skip-Spinner';

/**
 * API calls skip the service worker (ngsw-bypass). Through it, a call that could not reach the server (no connection, a
 * blocked network) came back as the worker's own "504 Gateway Timeout", which the screens read as a slow server
 * (30 Nov 2026: the server never saw those calls). Without it the browser reports the failure as it is (status 0).
 */
export const NGSW_BYPASS = 'ngsw-bypass';

@Injectable()
export class HttpInterceptorInterceptor implements HttpInterceptor {
  constructor(
    private _configService: ConfigureService,
    private _translation: TranslateService,
    private toast: ToastrService,
    private spinner: NgxSpinnerService, // Inject NgxSpinnerService
    private router: Router // Import Router to navigate on error
  ) {}

  intercept(req: HttpRequest<any>, next: HttpHandler): Observable<HttpEvent<any>> {
    // Requests that show their own loading state (the TRIPS Staff screens) skip the full-screen spinner
    const quiet = req.headers.has(SKIP_SPINNER);
    if (quiet) req = req.clone({ headers: req.headers.delete(SKIP_SPINNER) });
    // Show spinner when request starts
    if (!quiet) this.spinner.show();
    if (/\/api\//i.test(req.url) && !req.headers.has(NGSW_BYPASS)) req = req.clone({ setHeaders: { [NGSW_BYPASS]: 'true' } });
    // The market the dashboard is on (2 Dec 2026): the server lists that market only. Egypt when none was chosen.
    if (/\/api\//i.test(req.url) && !req.headers.has(MARKET_HEADER)) req = req.clone({ setHeaders: { [MARKET_HEADER]: storedMarket() } });

    let authReq = req;
    const token = this._configService.UserToken();
    let Lang = this._translation.currentLang;
    Lang = Lang === 'ar' ? 'ar' : 'en';
    // A request that chose its language keeps it (forms send en-US so the server reads decimal numbers)
    const languageHeader =
      req.headers.get('Accept-Language') ?? (/\/TripStar\//i.test(req.url) ? (Lang === 'ar' ? 'ar-EG' : 'en-US') : Lang);

    if (token !== null && token !== undefined && token !== '') {
      // The token goes once, in Authorization. It used to go twice (also in a "token" header nothing reads): with an
      // admin's 188 permissions the token is ~8 KB, and two copies took the request past the server's 16 KB header
      // limit, so it dropped the connection and every call failed (30 Nov 2026).
      authReq = req.clone({
        headers: req.headers.delete('token'),
        setHeaders: {
          Authorization: `Bearer ${token}`,
          'Accept-Language': languageHeader
        }
      });
    }

    // On a weak line a request that only reads is sent again by itself (27 Dec 2026)
    const signedInAs = (jwt: string | null) => () => this._configService.UserToken() === jwt;
    return next.handle(authReq).pipe(
      retryReads(authReq, signedInAs(token)),
      catchError((err) => {
        // An expired access token: renew it with the saved refresh token and send the request once more.
        // When the server refuses to renew it, sign in again; when the server was not reached, the session may still be
        // good: refreshSession fails with that error and nobody is signed out (27 Dec 2026).
        if (err instanceof HttpErrorResponse && err.status === 401 && token) {
          return this._configService.refreshSession().pipe(
            switchMap((fresh) => {
              if (!fresh) {
                this._configService.Logout();
                return throwError(() => err);
              }
              const again = authReq.clone({ setHeaders: { Authorization: `Bearer ${fresh}` } });
              return next.handle(again).pipe(retryReads(again, signedInAs(fresh)));
            })
          );
        }
        return throwError(() => err);
      }),
      // Hide spinner when request finishes (success or error)
      finalize(() => {
        if (!quiet) this.spinner.hide();
      })
    );
  }
}
