import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ImageEntry, ImagesFieldComponent, arrangedImages, imagesToSend } from './form-kit';

/** 1 Dec 2026 (the owner): "to change the cover I have to remove every picture". A star and arrows on each picture. */
describe('picture order', () => {
  const a = new File(['a'], 'a.jpg', { type: 'image/jpeg' });
  const b = new File(['b'], 'b.jpg', { type: 'image/jpeg' });

  it('keeps what the staff arranged, drops what was removed and adds what was just picked', () => {
    expect(arrangedImages(null, [10, 11], [a])).toEqual([10, 11, a]);
    expect(arrangedImages([a, 11, 10], [10, 11], [a])).toEqual([a, 11, 10]);
    expect(arrangedImages([a, 11, 10], [10], [a, b])).toEqual([a, 10, b]);

    const sent = imagesToSend([b, 11, a, 10], [10, 11], ['/i/10.jpg', '/i/11.jpg'], [a, b]);
    expect(sent.files).toEqual([b, a]);
    expect(sent.order).toEqual(['new:0', 'url:/i/11.jpg', 'new:1', 'url:/i/10.jpg']);
  });

  @Component({
    standalone: true,
    imports: [ImagesFieldComponent],
    template: `
      <ts-images-field [files]="[]" [existing]="urls" [existingIds]="[1, 2, 3]" [(order)]="order"></ts-images-field>
      <ts-images-field [files]="[]" [existing]="urls" [cover]="false"></ts-images-field>
    `
  })
  class HostComponent {
    urls = ['/i/1.jpg', '/i/2.jpg', '/i/3.jpg'];
    order: ImageEntry[] | null = null;
  }

  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
      providers: [{ provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } }]
    })
  );

  it('the star makes a picture the cover and the arrows move it one place; papers have neither', () => {
    const f = TestBed.createComponent(HostComponent);
    f.detectChanges();
    const [ordered, papers] = Array.from(f.nativeElement.querySelectorAll('ts-images-field')) as HTMLElement[];
    const stars = () => Array.from(ordered.querySelectorAll('.ts-images__btn--star')) as HTMLButtonElement[];
    const imgs = () => Array.from(ordered.querySelectorAll('img')).map((i) => i.getAttribute('src'));

    expect(stars().length).toBe(2); // the cover has none
    stars()[1].click();
    f.detectChanges();
    expect(f.componentInstance.order).toEqual([3, 1, 2]);
    expect(imgs()[0]).toContain('/i/3.jpg');

    // the first can't move back, the last can't move on
    const after = Array.from(ordered.querySelectorAll('.ts-images__move button')) as HTMLButtonElement[];
    expect(after.length).toBe(4);
    after[0].click(); // the cover moves on one place
    f.detectChanges();
    expect(f.componentInstance.order).toEqual([1, 3, 2]);

    expect(papers.querySelectorAll('.ts-images__btn--star, .ts-images__move').length).toBe(0);
  });
});
