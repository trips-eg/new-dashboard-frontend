import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ToastrService } from 'ngx-toastr';
import { ImagesFieldComponent } from './form-kit';

/** 13 Dec 2026 (the owner): a Trip Star's saved picture had no way to be changed. One saved picture can be replaced. */
describe('one saved picture', () => {
  @Component({
    standalone: true,
    imports: [ImagesFieldComponent],
    template: `
      <ts-images-field [files]="files" (filesChange)="files = $event" [existing]="files.length ? [] : ['/images/TripStars/a.png']" [multiple]="false" shape="wide"></ts-images-field>
      <ts-images-field [files]="[]" [existing]="['/i/1.jpg', '/i/2.jpg']"></ts-images-field>
    `
  })
  class HostComponent {
    files: File[] = [];
  }

  beforeEach(() =>
    TestBed.configureTestingModule({
      imports: [HostComponent, TranslateModule.forRoot()],
      providers: [{ provide: ToastrService, useValue: { error: () => undefined, success: () => undefined } }]
    })
  );

  it('offers «غيّر الصورة» on a single saved picture, and the new file takes its place', () => {
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    const [single, many] = fixture.nativeElement.querySelectorAll('ts-images-field');
    expect(single.querySelectorAll('.ts-images__replace-saved').length).toBe(1);
    expect(single.querySelector('.ts-images__add')).toBeNull();
    expect(many.querySelectorAll('.ts-images__replace-saved').length).toBe(0, 'a gallery adds pictures instead');

    const file = new File(['x'], 'new.png', { type: 'image/png' });
    const input = single.querySelector('.ts-images__replace-saved input') as HTMLInputElement;
    const dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(fixture.componentInstance.files).toEqual([file]);
  });
});
