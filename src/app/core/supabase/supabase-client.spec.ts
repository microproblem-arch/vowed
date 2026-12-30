import { TestBed } from '@angular/core/testing';
import { onTestFinished, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { SUPABASE_CLIENT, validateSupabaseConfig } from './supabase-client';

describe('SUPABASE_CLIENT', () => {
  it('never logs in with tokens from the address, which anyone could send as a link', async () => {
    const configured = environment.supabase;
    environment.supabase = {
      url: 'http://127.0.0.1:54321',
      publishableKey: 'sb_publishable_test-fixture',
    };
    const request = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Not expected'));
    onTestFinished(() => {
      environment.supabase = configured;
      request.mockRestore();
      history.replaceState(null, '', location.pathname);
    });
    history.replaceState(
      null,
      '',
      '#access_token=a.b.c&refresh_token=d&expires_in=3600&token_type=bearer',
    );

    const { data } = await TestBed.inject(SUPABASE_CLIENT).auth.getSession();
    expect(data.session).toBeNull();
    expect(request).not.toHaveBeenCalled();
  });
});

describe('validateSupabaseConfig', () => {
  const localUrl = 'http://127.0.0.1:54321';
  const hostedUrl = 'https://project.example.invalid';
  const publishableKey = 'sb_publishable_test-fixture';

  it.each([
    [localUrl, ''],
    [' ', publishableKey],
  ])('rejects missing configuration', (url, key) => {
    expect(() => validateSupabaseConfig(url, key, false)).toThrow('Supabase is not configured.');
  });

  it.each(['not a URL', 'ftp://localhost:54321'])('requires an HTTP or HTTPS URL (%s)', (url) => {
    expect(() => validateSupabaseConfig(url, publishableKey, false)).toThrow('HTTP or HTTPS');
  });

  it.each([
    'http://user@localhost:54321',
    'http://localhost:54321?key=value',
    'http://localhost:54321#fragment',
  ])('rejects credentials, a query, or a fragment in the URL (%s)', (url) => {
    expect(() => validateSupabaseConfig(url, publishableKey, false)).toThrow(
      'without credentials, a query, or a fragment',
    );
  });

  it.each([localUrl, 'https://localhost:54321', 'http://[::1]:54321'])(
    'accepts a loopback development URL (%s)',
    (url) => {
      expect(validateSupabaseConfig(url, publishableKey, false).origin).toBe(url);
    },
  );

  it.each([hostedUrl, 'https://127.0.0.1.example.invalid'])(
    'rejects a non-loopback development URL (%s)',
    (url) => {
      expect(() => validateSupabaseConfig(url, publishableKey, false)).toThrow(
        'for local development',
      );
    },
  );

  it('accepts an HTTPS hosted URL', () => {
    expect(validateSupabaseConfig(hostedUrl, publishableKey, true).origin).toBe(hostedUrl);
  });

  it.each(['http://project.example.invalid', 'https://localhost:54321'])(
    'rejects an HTTP or loopback hosted URL (%s)',
    (url) => {
      expect(() => validateSupabaseConfig(url, publishableKey, true)).toThrow('for hosted builds');
    },
  );

  it('rejects a key with a privileged prefix', () => {
    expect(() => validateSupabaseConfig(localUrl, 'sb_secret_test', false)).toThrow(
      'Supabase requires an sb_publishable_ key',
    );
  });
});
