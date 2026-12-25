import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { ticketFrom, ticketJson, ticketLimitsError, ticketsError, TicketRow, TicketsEditorComponent } from './form-kit';

/**
 * 25 Dec 2026 (the owner): the tickets of a trip and of a Hajj / Umrah package take a minimum and a maximum in one
 * booking, with the checks an outing ticket's booking rule has. Both forms share this editor.
 */
describe('trip and Umrah ticket limits', () => {
  const row = (over: Partial<TicketRow> = {}): TicketRow => ({
    id: null, type: 'تذكرة فرد في غرفة دبل', hotel: '', description: '', price: '7,300', childPrice: '', quantity: '2', min: '', max: '', active: true, ...over
  });

  it('reads the saved limits: a minimum of 1 and no maximum show as empty fields', () => {
    expect(ticketFrom({ id: 5, ticketType: 'دبل', price: 7300, minQuantity: 2, maxQuantity: 4 })).toEqual(jasmine.objectContaining({ min: '2', max: '4' }));
    expect(ticketFrom({ id: 6, ticketType: 'سنجل', price: 9000, minQuantity: 1, maxQuantity: null })).toEqual(jasmine.objectContaining({ min: '', max: '' }));
    expect(ticketFrom({ id: 7, ticketType: 'قديمة', price: 100 })).toEqual(jasmine.objectContaining({ min: '', max: '' }));
  });

  it('always sends both, so emptying the fields clears a saved limit', () => {
    expect(ticketJson(row({ min: '٢', max: '4' }))).toEqual(jasmine.objectContaining({ minQuantity: 2, maxQuantity: 4 }));
    expect(ticketJson(row())).toEqual(jasmine.objectContaining({ minQuantity: 1, maxQuantity: null }));
    expect(ticketJson(row({ id: 9, min: '3' }), false)).toEqual(jasmine.objectContaining({ minQuantity: 3, maxQuantity: null }));
  });

  it('refuses a minimum under 1 and a maximum under the minimum, like a booking rule', () => {
    expect(ticketLimitsError(row())).toBeNull();
    expect(ticketLimitsError(row({ min: '2', max: '2' }))).toBeNull();
    expect(ticketLimitsError(row({ max: '3' }))).toBeNull();
    expect(ticketLimitsError(row({ min: '0' }))).toBe('APP.minAtLeastOne');
    expect(ticketLimitsError(row({ min: '4', max: '3' }))).toBe('APP.maxBelowMin');
    expect(ticketLimitsError(row({ max: '0' }))).toBe('APP.maxBelowMin');

    // the form's own check stops the save with the same message; a blank row is still ignored
    expect(ticketsError([row({ min: '2', max: '6' })])).toBeNull();
    expect(ticketsError([row(), row({ min: '4', max: '3' })])).toBe('APP.maxBelowMin');
    expect(ticketsError([row({ type: '', price: '', min: '0' })])).toBeNull();
  });

  it('the editor has the two fields on every ticket and says what is wrong while typing', () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot(), TicketsEditorComponent] });
    const fixture = TestBed.createComponent(TicketsEditorComponent);
    fixture.componentInstance.rows = [row({ min: '4', max: '3' }), row({ min: '2', max: '5' })];
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text.split('APP.minPerBooking').length - 1).toBe(2);
    expect(text.split('APP.maxPerBooking').length - 1).toBe(2);
    expect(text.split('APP.maxBelowMin').length - 1).toBe(1);

    fixture.componentInstance.add();
    expect(fixture.componentInstance.rows[2]).toEqual(jasmine.objectContaining({ min: '', max: '' }));
  });
});
