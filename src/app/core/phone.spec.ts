import { toPhoneDigits, whatsappUrl } from './phone';

describe('toPhoneDigits', () => {
  it.each([
    ['012-345 6789', '60123456789'],
    ['+60 12-345 6789', '60123456789'],
    ['60123456789', '60123456789'],
    ['+60 (0)12-345 6789', '60123456789'],
    ['(03) 1234 5678', '60312345678'],
    ['+65 8123 4567', '6581234567'],
  ])('reads %s', (text, digits) => {
    expect(toPhoneDigits(text)).toBe(digits);
  });

  it.each([
    '',
    '123',
    '12-345 6789',
    '6581234567',
    '0060123456789',
    'call me',
    '012-345 6789 ext 2',
    '1'.repeat(16),
  ])('refuses "%s"', (text) => {
    expect(toPhoneDigits(text)).toBeNull();
  });
});

describe('whatsappUrl', () => {
  it('keeps every character of the message', () => {
    const message = 'Aisyah & Danial #1?\nTotal: RM 100 + RM 20, 100%';
    const url = new URL(whatsappUrl('60123456789', message));
    expect(url.origin + url.pathname).toBe('https://wa.me/60123456789');
    expect([...url.searchParams]).toEqual([['text', message]]);
  });
});
