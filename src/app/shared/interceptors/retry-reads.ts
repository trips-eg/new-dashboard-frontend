import { HttpErrorResponse, HttpRequest } from '@angular/common/http';
import { MonoTypeOperatorFunction, of, retry, switchMap, throwError, timer } from 'rxjs';

/** The lists read with a POST (their filters are the body): these addresses only read. */
const READING_POSTS =
  /\/api\/(staff\/lists\/[^/]+|staff\/filters\/[^/]+\/(facets|count)|staff\/bookings\/list|staff\/custom-requests\/search|staff\/wallet-transactions|\w+\/Get\w+)\/?$/i;

/**
 * A few of the backend's GETs change something: using a ticket, blocking (it flips), sending an email again, deleting
 * the account. A second «use» would answer «already used» at the gate for a good ticket.
 */
const WRITING_GETS = /\/(UseTicketSerialNumber|BlockUnBlock\w*|SendEmail|DeleteAccount|Logout)\/?$/i;

const WAITS = [500, 1500];

export function onlyReads(req: Pick<HttpRequest<unknown>, 'method' | 'url' | 'body'>): boolean {
  const path = req.url.split('?')[0];
  if (req.method === 'GET') return !WRITING_GETS.test(path);
  return req.method === 'POST' && READING_POSTS.test(path) && !(req.body instanceof FormData);
}

/** The server was not reached, or it is restarting: the request itself was not refused. */
export function unreachable(e: unknown): boolean {
  return e instanceof HttpErrorResponse && [0, 502, 503, 504].includes(e.status);
}

/**
 * 27 Dec 2026, as in the Partners app: on a weak line one dropped connection was enough to turn a screen into an error.
 * A request that only reads is sent again by itself, up to twice, after a short wait. Anything that saves, pays or sends
 * is never repeated: its first try may have gone through.
 */
export function retryReads<T>(req: HttpRequest<unknown>, stillSignedIn: () => boolean): MonoTypeOperatorFunction<T> {
  const reads = onlyReads(req);
  return retry({
    count: WAITS.length,
    delay: (e, tried) => {
      if (!reads || !unreachable(e)) return throwError(() => e);
      // Asked after the wait: the account may have signed out meanwhile
      return timer(WAITS[tried - 1]).pipe(switchMap(() => (stillSignedIn() ? of(true) : throwError(() => e))));
    }
  });
}
