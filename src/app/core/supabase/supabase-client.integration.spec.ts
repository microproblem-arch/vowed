import { TestBed } from '@angular/core/testing';
import { onTestFinished, vi } from 'vitest';
import { environment } from '../../../environments/environment';
import { SUPABASE_CLIENT } from './supabase-client';

describe('SUPABASE_CLIENT against local Supabase', () => {
  it('reuses the client and receives HTTP 200 from the loopback Storage API', async () => {
    expect(environment.production, 'Run this test with the local Angular configuration.').toBe(
      false,
    );
    const apiUrl = environment.supabase.url.replace(/\/$/, '');
    const bucketUrl = new URL(`${apiUrl}/storage/v1/bucket`).href;
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    onTestFinished(() => {
      fetchSpy.mockRestore();
    });

    const client = TestBed.inject(SUPABASE_CLIENT);
    onTestFinished(() => client.auth.dispose());
    expect(TestBed.inject(SUPABASE_CLIENT)).toBe(client);

    const { error } = await client.storage.listBuckets();
    expect(error, 'Start local Supabase and check the API URL and publishable key.').toBeNull();

    expect(fetchSpy.mock.settledResults).toContainEqual({
      type: 'fulfilled',
      value: expect.objectContaining({ url: bucketUrl, status: 200 }),
    });
  });
});
