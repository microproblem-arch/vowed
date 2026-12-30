import { TestBed } from '@angular/core/testing';
import { onTestFinished, vi } from 'vitest';
import { HumanCheckComponent } from './human-check.component';
import { LOAD_TURNSTILE, TURNSTILE_SITE_KEY } from './turnstile';

describe('HumanCheckComponent', () => {
  const render = vi.fn();
  const remove = vi.fn();
  const load = vi.fn();
  /** What the page gave Turnstile for the latest check. */
  const callbacks = () => render.mock.lastCall![1];

  beforeEach(() => {
    vi.resetAllMocks();
    load.mockResolvedValue({ render, remove });
    render.mockReturnValueOnce('widget-1').mockReturnValueOnce('widget-2');
  });

  function create(siteKey = 'site-key') {
    TestBed.configureTestingModule({
      providers: [
        { provide: TURNSTILE_SITE_KEY, useValue: siteKey },
        { provide: LOAD_TURNSTILE, useValue: load },
      ],
    });
    const fixture = TestBed.createComponent(HumanCheckComponent);
    fixture.detectChanges();
    return fixture;
  }

  async function startCheck(fixture: ReturnType<typeof create>, times = 1) {
    const result = fixture.componentInstance.check();
    await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(times));
    return result;
  }

  it('loads and shows nothing without a site key', async () => {
    const fixture = create('');
    await expect(fixture.componentInstance.check()).resolves.toEqual({ status: 'passed' });
    expect(load).not.toHaveBeenCalled();
  });

  it('gets a new token for every request, because a token works once', async () => {
    const fixture = create();
    render.mockReset().mockImplementation((_, options) => {
      queueMicrotask(() => options.callback(`token-${render.mock.calls.length}`));
      return `widget-${render.mock.calls.length}`;
    });
    await expect(startCheck(fixture)).resolves.toEqual({ status: 'passed', token: 'token-1' });
    expect(remove).toHaveBeenCalledWith('widget-1');
    await expect(startCheck(fixture, 2)).resolves.toEqual({ status: 'passed', token: 'token-2' });
    expect(render.mock.lastCall![1].sitekey).toBe('site-key');
  });

  it.each(['error-callback', 'timeout-callback', 'expired-callback', 'unsupported-callback'])(
    'reports a failure and allows another try (%s)',
    async (callback) => {
      const fixture = create();
      const first = fixture.componentInstance.check();
      await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(1));
      callbacks()[callback]();
      await expect(first).resolves.toEqual({ status: 'failed' });
      expect(remove).toHaveBeenCalledWith('widget-1');

      const second = fixture.componentInstance.check();
      await vi.waitFor(() => expect(render).toHaveBeenCalledTimes(2));
      callbacks().callback('fresh');
      await expect(second).resolves.toEqual({ status: 'passed', token: 'fresh' });
    },
  );

  it.each([
    [242, 'compact'],
    [282, 'compact'],
    [312, 'flexible'],
  ])('fits in a page column of %i pixels', async (width, size) => {
    const fixture = create();
    const column = fixture.nativeElement.parentElement as HTMLElement;
    vi.spyOn(column, 'clientWidth', 'get').mockReturnValue(width);
    void fixture.componentInstance.check();
    await vi.waitFor(() => expect(render).toHaveBeenCalled());
    expect(callbacks().size).toBe(size);
  });

  it('stops waiting for an invisible check, but not for a person', async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const fixture = create();
    const silent = fixture.componentInstance.check();
    await vi.advanceTimersByTimeAsync(30_000);
    await expect(silent).resolves.toEqual({ status: 'failed' });

    const interactive = fixture.componentInstance.check();
    await vi.advanceTimersByTimeAsync(0);
    callbacks()['before-interactive-callback']();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('complete this security check');
    await vi.advanceTimersByTimeAsync(120_000);
    callbacks().callback('solved');
    await expect(interactive).resolves.toEqual({ status: 'passed', token: 'solved' });
  });

  it('explains a blocked script, and loads it again on the next try', async () => {
    load.mockRejectedValueOnce(new Error('blocked')).mockRejectedValueOnce(new Error('blocked'));
    const fixture = create();
    await expect(fixture.componentInstance.check()).resolves.toEqual({ status: 'not-loaded' });
    const next = fixture.componentInstance.check();
    await vi.waitFor(() => expect(render).toHaveBeenCalled());
    callbacks().callback('token');
    await expect(next).resolves.toMatchObject({ status: 'passed' });
  });

  it('ends an open check when the page is left', async () => {
    const fixture = create();
    const result = fixture.componentInstance.check();
    await vi.waitFor(() => expect(render).toHaveBeenCalled());
    fixture.destroy();
    await expect(result).resolves.toEqual({ status: 'left' });
    expect(remove).toHaveBeenCalledWith('widget-1');
  });
});
