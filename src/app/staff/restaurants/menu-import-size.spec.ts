import { TestBed } from '@angular/core/testing';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { Observable, of, throwError } from 'rxjs';
import { ApiError } from '../core/staff-http';
import { StaffSession } from '../core/session';
import { MenuDraft, RestaurantsApi } from './restaurants-api';
import { MENU_BIG_PDF_BYTES, MENU_MAX_PDF_BYTES, MENU_MAX_PHOTO_BYTES, MENU_MAX_REQUEST_BYTES, RestaurantMenuImportSheetComponent, menuFileMb } from './restaurant-manage';

/**
 * «ارفع المنيو» and a file over what the server takes (21 Dec 2026): «منيو كاردو» was 52.9 MB (8 scanned pages), the
 * server cut the upload and the screen said there was no internet.
 */
describe('menu import: file sizes (21 Dec 2026)', () => {
  /** A file that says it is [bytes] long, without holding them. */
  const file = (name: string, type: string, bytes: number): File => {
    const f = new File(['x'], name, { type });
    Object.defineProperty(f, 'size', { value: bytes });
    return f;
  };
  const list = (...files: File[]) => files as unknown as FileList;

  let toasts: string[];
  let sent: File[][];
  let answer: () => Observable<MenuDraft>;

  beforeEach(() => {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('menu_draft.'))
      .forEach((k) => localStorage.removeItem(k));
    toasts = [];
    sent = [];
    answer = () => of({ sections: [], dishes: 0, needsReview: 0, minimumDiscountPercent: 0, discountAdvice: [20], warnings: [] } as unknown as MenuDraft);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        { provide: ToastrService, useValue: { error: (m: string) => toasts.push(m), success: () => undefined } },
        { provide: StaffSession, useValue: { isVendor: false, can: () => true } },
        { provide: RestaurantsApi, useValue: { readMenu: (_: number, files: File[]) => (sent.push(files), answer()) } }
      ]
    });
  });

  const sheet = () => {
    const f = TestBed.createComponent(RestaurantMenuImportSheetComponent);
    f.componentInstance.restaurantId = 3;
    f.detectChanges();
    return f.componentInstance;
  };

  it('reads a size without rounding it down under the limit', () => {
    expect(menuFileMb(55469670)).toBe('52.9');
    expect(menuFileMb(MENU_BIG_PDF_BYTES + 1)).toBe('20.1');
    expect(menuFileMb(8850000)).toBe('8.5');
  });

  // since the server makes a heavy PDF smaller itself, it takes up to 100 MB
  it('refuses a PDF over 100 MB when picked, with its size, and keeps the files already picked', () => {
    const words = spyOn(TestBed.inject(TranslateService), 'instant').and.callThrough();
    const c = sheet();
    c.add(list(file('p1.jpg', 'image/jpeg', 900_000)));
    c.add(list(file('huge.pdf', 'application/pdf', 110 * 1024 * 1024)));
    expect(toasts).toEqual(['APP.rsImportPdfTooBig']);
    expect(words).toHaveBeenCalledWith('APP.rsImportPdfTooBig', jasmine.objectContaining({ size: '110.0', max: '100' }));
    expect(c.files.map((f) => f.name)).toEqual(['p1.jpg']);
    expect(c.bigPdfMb).toBeNull();

    // exactly the limit is taken, and replaces the photos
    c.add(list(file('menu.pdf', 'application/pdf', MENU_MAX_PDF_BYTES)));
    expect(c.files.map((f) => f.name)).toEqual(['menu.pdf']);
    expect(toasts.length).toBe(1);
  });

  it('takes the 52.9 MB scan and says it will take longer; a light PDF has no such word', () => {
    const c = sheet();
    c.add(list(file('scan.pdf', 'application/pdf', 55469670)));
    expect(toasts).toEqual([]);
    expect(c.files.map((f) => f.name)).toEqual(['scan.pdf']);
    expect(c.bigPdfMb).toBe('52.9');

    c.add(list(file('menu.pdf', 'application/pdf', MENU_BIG_PDF_BYTES)));
    expect(c.bigPdfMb).toBeNull();
    c.add(list(file('p1.jpg', 'image/jpeg', 9_000_000)));
    expect(c.bigPdfMb).toBeNull();
  });

  it('leaves out a photo over 10 MB and takes the others', () => {
    const words = spyOn(TestBed.inject(TranslateService), 'instant').and.callThrough();
    const c = sheet();
    c.add(list(file('a.jpg', 'image/jpeg', 2_000_000), file('huge.png', 'image/png', MENU_MAX_PHOTO_BYTES + 1), file('b.webp', 'image/webp', 3_000_000)));
    expect(toasts).toEqual(['APP.rsImportPhotoTooBig']);
    expect(words).toHaveBeenCalledWith('APP.rsImportPhotoTooBig', jasmine.objectContaining({ name: 'huge.png', size: '10.1', max: '10' }));
    expect(c.files.map((f) => f.name)).toEqual(['a.jpg', 'b.webp']);
  });

  it('says the files are too big on a 413, and on an upload cut without an answer when they are big', () => {
    const c = sheet();
    c.add(list(file('menu.pdf', 'application/pdf', 5_000_000)));
    answer = () => throwError(() => new ApiError(413, null, null));
    c.read();
    expect(sent.length).toBe(1);
    expect(toasts).toEqual(['APP.rsImportTooBig']);

    // more than the server takes in all, cut without an answer
    c.files = [file('a.pdf', 'application/pdf', MENU_MAX_REQUEST_BYTES + 1)];
    answer = () => throwError(() => new ApiError(0, 'NETWORK', null));
    c.read();
    expect(toasts).toEqual(['APP.rsImportTooBig', 'APP.rsImportTooBig']);

    // an upload the server takes that fails the same way is the network: a small one, and the 52.9 MB scan
    c.files = [file('menu.pdf', 'application/pdf', 5_000_000)];
    c.read();
    expect(toasts[2]).toBe('APP.errNetwork');
    c.files = [file('scan.pdf', 'application/pdf', 55469670)];
    c.read();
    expect(toasts[3]).toBe('APP.errNetwork');
    expect(c.busy).toBeFalse();
  });
});
