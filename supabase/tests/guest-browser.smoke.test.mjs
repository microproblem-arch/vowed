import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import { changeLocalDatabase } from './local-supabase.mjs';

// Drives the guest pages in a real browser against `npm start` and local Supabase. It talks to Edge or
// Chrome through the DevTools protocol, so it needs no browser-testing dependency.
// Set SMOKE_SCREENSHOTS to a folder to also save phone-sized screenshots.
const appUrl = 'http://localhost:4200';
const browserPath = [
  process.env.BROWSER_PATH,
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
].find((candidate) => candidate && existsSync(candidate));

async function waitFor(check, description) {
  const deadline = Date.now() + 10_000;
  let last;
  while (Date.now() < deadline) {
    last = await Promise.resolve(check()).catch((error) => error);
    if (last && !(last instanceof Error)) {
      return last;
    }
    await sleep(50);
  }
  throw new Error(`Timed out: ${description}`, { cause: last });
}

/** Starts a browser with an empty profile. Each `openTab` is a separate phone with its own storage. */
async function startBrowser(t) {
  const profile = await mkdtemp(path.join(tmpdir(), 'vowed-smoke-'));
  const child = execFile(browserPath, [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-first-run',
    `--user-data-dir=${profile}`,
    'about:blank',
  ]);
  const closed = new Promise((resolve) => child.once('exit', resolve));
  const portFile = await waitFor(
    () => readFile(path.join(profile, 'DevToolsActivePort'), 'utf8'),
    'the browser to start',
  );
  const [port, socketPath] = portFile.trim().split('\n');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${socketPath}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });

  let lastId = 0;
  const waiting = new Map();
  const problems = [];
  socket.onmessage = ({ data }) => {
    const { id, result, error, method, params } = JSON.parse(data);
    if (id) {
      const { resolve, reject } = waiting.get(id);
      waiting.delete(id);
      error ? reject(new Error(error.message)) : resolve(result);
    } else if (method === 'Runtime.exceptionThrown') {
      problems.push(params.exceptionDetails.exception?.description ?? params.exceptionDetails.text);
    }
  };
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      waiting.set(++lastId, { resolve, reject });
      socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
    });

  t.after(async () => {
    await send('Browser.close').catch(() => undefined);
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  async function openTab() {
    const { browserContextId } = await send('Target.createBrowserContext');
    const { targetId } = await send('Target.createTarget', {
      url: 'about:blank',
      browserContextId,
    });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    await Promise.all([call('Page.enable'), call('Runtime.enable'), call('Network.enable')]);
    await call('Emulation.setDeviceMetricsOverride', {
      width: 390,
      height: 844,
      deviceScaleFactor: 1,
      mobile: true,
    });

    async function run(expression) {
      const { result, exceptionDetails } = await call('Runtime.evaluate', {
        expression,
        returnByValue: true,
      });
      assert.equal(exceptionDetails, undefined, expression);
      return result.value;
    }
    const button = (text) =>
      `[...document.querySelectorAll('a, button')].find((item) => item.textContent.trim().includes(${JSON.stringify(text)}))`;

    return {
      call,
      run,
      path: () => run('location.pathname'),
      goTo: (url) => call('Page.navigate', { url: appUrl + url }),
      shows: (text) =>
        waitFor(
          () => run(`document.body.innerText.includes(${JSON.stringify(text)})`),
          `the page to show "${text}"`,
        ),
      isAt: (expected) =>
        waitFor(
          () => run(`location.pathname === ${JSON.stringify(expected)}`),
          `the address ${expected}`,
        ),
      has: (text) => run(`!!${button(text)}`),
      click: async (text) => {
        await waitFor(() => run(`!!${button(text)} && !${button(text)}.disabled`), `"${text}"`);
        await run(`${button(text)}.click()`);
      },
      type: async (selector, text) => {
        await waitFor(() => run(`!!document.querySelector('${selector}')`), selector);
        await run(`document.querySelector('${selector}').select()`);
        await call('Input.insertText', { text });
      },
    };
  }
  return { openTab, problems };
}

test('guest pages in a browser', async (t) => {
  assert.ok(browserPath, 'Install Edge or Chrome, or set BROWSER_PATH.');
  const app = await fetch(appUrl).catch(() => null);
  assert.ok(app?.ok, 'Run `npm start` in another terminal first.');

  const { admin, couple, otherCouple, createPackage, bookAndPublish } = await createEventFixtures(
    t,
    'smoke',
  );
  const withWishes = await createPackage('Wishes', { features: ['invitation', 'wishes'] });
  const publish = (customer = couple) =>
    bookAndPublish(customer, { target_package_id: withWishes.id });
  const [first, second, cancelled, expired, closed] = await Promise.all([
    publish(),
    publish(otherCouple),
    publish(),
    publish(),
    publish(),
  ]);
  const { openTab, problems } = await startBrowser(t);
  const screenshots = process.env.SMOKE_SCREENSHOTS;
  const firstUrl = `/e/${first.slug}`;
  const secondUrl = `/e/${second.slug}`;
  const readRows = async (customer, table, columns, eventId) => {
    const { data, error } = await customer.client
      .from(table)
      .select(columns)
      .eq('event_id', eventId)
      .order('created_at');
    assert.equal(error, null);
    return data;
  };
  async function joinAs(tab, url, name) {
    await tab.goTo(url);
    await tab.click('Sertai & kongsi kenangan');
    await tab.type('input[name="name"]', name);
    await tab.click('Teruskan');
    await tab.isAt(`${url}/home`);
    await tab.shows(`Hai, ${name}`);
  }
  async function sendWish(tab, message) {
    await tab.click('Tinggalkan ucapan');
    await tab.type('textarea', message);
    await tab.click('Hantar ucapan');
  }

  const lee = await openTab();

  await t.test('opens a real invitation', async () => {
    await lee.goTo(firstUrl);
    await lee.shows('Jemput datang');
    const text = await lee.run('document.body.innerText');
    for (const detail of ['Sofea', 'Irfan', '11:00', 'Dewan Seri']) {
      assert.ok(text.includes(detail), detail);
    }
  });

  await t.test('joins with a name and keeps the guest after a refresh', async () => {
    await lee.goTo(`${firstUrl}/home`);
    await lee.isAt(`${firstUrl}/name`);
    await joinAs(lee, firstUrl, 'Lee');

    await lee.call('Page.reload');
    await lee.shows('Hai, Lee');
    await lee.goTo(firstUrl);
    await lee.shows('Teruskan sebagai Lee');
    assert.equal(await lee.has('Sertai & kongsi kenangan'), false);
  });

  await t.test('sends a wish to the couple', async () => {
    await lee.click('Teruskan sebagai Lee');
    await sendWish(lee, 'Selamat pengantin baru 💐');
    await lee.isAt(`${firstUrl}/thanks`);
    const wishes = await readRows(couple, 'trn_wish', 'message, mst_guest(name)', first.id);
    assert.deepEqual(wishes, [
      { message: 'Selamat pengantin baru 💐', mst_guest: { name: 'Lee' } },
    ]);
  });

  await t.test('two guests with the same name stay separate', async () => {
    const otherLee = await openTab();
    await joinAs(otherLee, firstUrl, 'Lee');
    await sendWish(otherLee, 'Dari Lee yang lain');
    await otherLee.isAt(`${firstUrl}/thanks`);
    await otherLee.shows('1 ucapan');

    const guests = await readRows(couple, 'mst_guest', 'id, name', first.id);
    assert.deepEqual(
      guests.map(({ name }) => name),
      ['Lee', 'Lee'],
    );
    const wishes = await readRows(couple, 'trn_wish', 'guest_id', first.id);
    assert.equal(new Set(wishes.map((wish) => wish.guest_id)).size, 2);
  });

  await t.test('joins another event separately, and keeps both', async () => {
    await lee.goTo(`${secondUrl}/wish`);
    await lee.isAt(`${secondUrl}/name`);
    await joinAs(lee, secondUrl, 'Pak Lee');
    await lee.goTo(`${firstUrl}/home`);
    await lee.shows('Hai, Lee');
    const guests = await readRows(otherCouple, 'mst_guest', 'name', second.id);
    assert.deepEqual(guests, [{ name: 'Pak Lee' }]);
  });

  await t.test('a secret from one event does not open another', async () => {
    const intruder = await openTab();
    await intruder.goTo(firstUrl);
    await intruder.shows('Sertai & kongsi kenangan');
    const stolen = await lee.run(`localStorage.getItem('vowed.guest.${second.slug}')`);
    await intruder.run(`localStorage.setItem('vowed.guest.${first.slug}', '${stolen}')`);
    await intruder.goTo(`${firstUrl}/home`);
    await intruder.isAt(`${firstUrl}/name`);
    assert.equal(await intruder.run(`localStorage.getItem('vowed.guest.${first.slug}')`), null);
  });

  await t.test('a failed wish can be retried, and is stored once', async () => {
    await lee.goTo(`${secondUrl}/wish`);
    await lee.type('textarea', 'Semoga bahagia');
    await lee.call('Network.setBlockedURLs', { urls: ['*/rpc/send_wish*'] });
    await lee.click('Hantar ucapan');
    await lee.shows('Vowed tidak dapat dihubungi');
    await lee.call('Network.setBlockedURLs', { urls: [] });
    await lee.click('Hantar ucapan');
    await lee.isAt(`${secondUrl}/thanks`);
    const wishes = await readRows(otherCouple, 'trn_wish', 'message', second.id);
    assert.deepEqual(wishes, [{ message: 'Semoga bahagia' }]);
  });

  await t.test('a connection problem keeps the guest and can be retried', async () => {
    await lee.call('Network.setBlockedURLs', { urls: ['*/rest/v1/*'] });
    await lee.goTo(`${firstUrl}/home`);
    await lee.shows('Jemputan tidak dapat dibuka');
    assert.equal(await lee.path(), `${firstUrl}/home`, 'The event link stays in the address bar');
    await lee.call('Network.setBlockedURLs', { urls: [] });
    await lee.click('Cuba lagi');
    await lee.shows('Hai, Lee');

    await lee.call('Network.setBlockedURLs', { urls: ['*/rest/v1/*'] });
    await lee.goTo(firstUrl);
    await lee.shows('Jemputan tidak dapat dibuka');
    await lee.call('Network.setBlockedURLs', { urls: [] });
    await lee.call('Page.reload');
    await lee.shows('Teruskan sebagai Lee');
  });

  await t.test('an event cancelled while a guest is writing stops the wish', async () => {
    const guest = await openTab();
    await joinAs(guest, `/e/${cancelled.slug}`, 'Sya');
    await guest.click('Tinggalkan ucapan');
    await guest.type('textarea', 'Terlambat');
    const cancellation = await admin.client.rpc('cancel_event', {
      target_event_id: cancelled.id,
      change_reason: 'Wedding called off',
    });
    assert.equal(cancellation.error, null);
    await guest.click('Hantar ucapan');
    await guest.shows('Majlis ini tidak tersedia');
    assert.equal(await guest.path(), `/e/${cancelled.slug}/wish`);
    await guest.call('Page.reload');
    await guest.shows('Majlis ini tidak tersedia');
    assert.deepEqual(await readRows(couple, 'trn_wish', 'id', cancelled.id), []);
  });

  await t.test('expired, closed and unknown events are explained', async () => {
    const returning = await openTab();
    await joinAs(returning, `/e/${closed.slug}`, 'Kam');
    await changeLocalDatabase([
      `update public.mst_event set event_date = '${dateFromToday(-15)}' where id = '${expired.id}'`,
      `update public.mst_event set event_date = '${dateFromToday(-4)}' where id = '${closed.id}'`,
    ]);

    const visitor = await openTab();
    for (const slug of [expired.slug, 'no-such-event']) {
      await visitor.goTo(`/e/${slug}`);
      await visitor.shows('Majlis ini tidak tersedia');
    }
    await visitor.goTo(`/e/${closed.slug}`);
    await visitor.shows('Tempoh perkongsian untuk majlis ini telah tamat.');
    assert.equal(await visitor.has('Sertai & kongsi kenangan'), false);

    await returning.goTo(`/e/${closed.slug}/home`);
    await returning.shows('Hai, Kam');
    assert.equal(await returning.has('Tinggalkan ucapan'), false);
  });

  await t.test('the sample event still works without joining anything real', async () => {
    const visitor = await openTab();
    await joinAs(visitor, '/e/najwa-farhan', 'Aina');
    await visitor.shows('Demo:');
  });

  await t.test('saves screenshots', { skip: !screenshots }, async () => {
    for (const [name, url] of [
      ['invitation', firstUrl],
      ['name', `${firstUrl}/name`],
      ['home', `${firstUrl}/home`],
      ['wish', `${firstUrl}/wish`],
      ['unavailable', '/e/no-such-event'],
      ['ended', `/e/${closed.slug}`],
    ]) {
      await lee.goTo(url);
      await lee.shows(name === 'unavailable' ? 'tidak tersedia' : 'Sofea');
      await sleep(500);
      const { data } = await lee.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(screenshots, `${name}.png`), data, 'base64');
    }
  });

  await t.test('no page raised an unexpected error', () => assert.deepEqual(problems, []));
});
