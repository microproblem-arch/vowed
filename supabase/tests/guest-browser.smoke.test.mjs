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

/** Draws a colourful test photo in the page and returns it as a file of the given type. */
const DRAW_PHOTO = `async (width, height, type, name) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  ['#c83232', '#32c864', '#3264c8', '#e6c896', '#202020', '#f5f5f5'].forEach((colour, index) => {
    context.fillStyle = colour;
    context.fillRect((index % 3) * width / 3, Math.floor(index / 3) * height / 2, width / 3, height / 2);
  });
  return new File([await canvas.convertToBlob({ type, quality: 1 })], name, { type });
}`;

// Drives the guest pages in a real browser against `npm start` and local Supabase. It talks to Edge or
// Chrome through the DevTools protocol, so it needs no browser-testing dependency.
// The browser's fake camera stands in for a phone camera.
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
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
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
        awaitPromise: true,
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
  const complete = await createPackage('Complete', {
    features: ['invitation', 'wishes', 'camera', 'gallery_upload'],
  });
  const cameraOnly = await createPackage('Camera only');
  // A customer has one open booking per event name and date, and these are booked at the same time.
  let eventCount = 0;
  const publish = (customer = couple, packageId = complete.id) =>
    bookAndPublish(customer, {
      target_package_id: packageId,
      new_event_name: `Sanding ${++eventCount}`,
    });
  const [cameraEvent, first, second, cancelled, expired, closed] = await Promise.all([
    publish(couple, cameraOnly.id),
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

  /** Chooses files as if the guest picked them from their phone. */
  const pickPhotos = (tab, files) =>
    tab.run(`(async () => {
      const draw = ${DRAW_PHOTO};
      const transfer = new DataTransfer();
      for (const file of ${JSON.stringify(files)}) {
        transfer.items.add(
          file.broken
            ? new File(['not a photo'], file.name, { type: '' })
            : await draw(file.width, file.height, file.type, file.name),
        );
      }
      const input = document.querySelector('input[type="file"]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  const photosOf = (customer, eventId) =>
    readRows(
      customer,
      'trn_media',
      'id, guest_id, source, photo_filter, storage_folder, size_bytes, thumbnail_size_bytes',
      eventId,
    );
  const sizeOf = (tab, url) =>
    tab.run(`(async () => {
      const response = await fetch(${JSON.stringify(url)});
      const { width, height } = await createImageBitmap(await response.blob());
      return [width, height];
    })()`);

  await t.test('shares gallery photos, and shows them again after a refresh', async () => {
    const guest = await openTab();
    await joinAs(guest, firstUrl, 'Galeri');
    await guest.click('Muat naik dari galeri');
    await guest.isAt(`${firstUrl}/gallery`);
    await pickPhotos(guest, [
      { name: 'large.jpg', type: 'image/jpeg', width: 4000, height: 3000 },
      { name: 'tall.png', type: 'image/png', width: 600, height: 900 },
      { name: 'web.webp', type: 'image/webp', width: 300, height: 300 },
      { name: 'phone.heic', broken: true },
    ]);
    await guest.shows('tidak dapat membuka 1 gambar');
    await guest.click('Muat naik 3 gambar');
    await guest.shows('3 daripada 3 dimuat naik');

    const photos = await photosOf(couple, first.id);
    assert.equal(photos.length, 3);
    assert.ok(photos.every((photo) => photo.source === 'gallery'));
    assert.ok(photos.every((photo) => photo.thumbnail_size_bytes <= 200_000));

    await guest.goTo(`${firstUrl}/album`);
    const albumLinks = `[...document.querySelectorAll('a.photo')].map((link) => [link.href, link.querySelector('img').src])`;
    const links = await waitFor(async () => {
      const found = await guest.run(albumLinks);
      return found.length === 3 && found;
    }, 'the album to show three photos');
    const sizes = [];
    for (const [image, thumbnail] of links) {
      sizes.push([await sizeOf(guest, image), await sizeOf(guest, thumbnail)]);
    }
    // Large photos become smaller, small ones keep their size.
    assert.deepEqual(sizes.map(String).sort(), [
      '2048,1536,480,360',
      '300,300,300,300',
      '600,900,320,480',
    ]);

    const stranger = await openTab();
    await joinAs(stranger, firstUrl, 'Galeri');
    await stranger.click('Album saya');
    await stranger.shows('Belum ada gambar');
  });

  await t.test('a photo upload survives a lost connection and leaving the page', async () => {
    const guest = await openTab();
    await joinAs(guest, secondUrl, 'Mak Su');
    await guest.click('Muat naik dari galeri');
    await pickPhotos(guest, [{ name: 'a.jpg', type: 'image/jpeg', width: 800, height: 600 }]);
    // The reservation works, but the files cannot be sent.
    await guest.call('Network.setBlockedURLs', { urls: ['*/storage/v1/*'] });
    await guest.click('Muat naik 1 gambar');
    await guest.shows('Memuat naik');
    await guest.click('Kembali ke laman tetamu');
    await guest.shows('1 gambar belum dihantar');
    await guest.call('Network.setBlockedURLs', { urls: [] });
    await guest.shows('1 gambar dikongsi');
    assert.equal((await photosOf(otherCouple, second.id)).length, 1);
  });

  await t.test(
    'a camera photo is saved as the guest saw it, with its style and frame',
    async () => {
      const guest = await openTab();
      await joinAs(guest, `/e/${cameraEvent.slug}`, 'Kamera');
      assert.equal(await guest.has('Muat naik dari galeri'), false);

      // Compares small copies, so only visible differences count.
      const readPixels = (url) =>
        guest.run(`(async () => {
        const image = await createImageBitmap(await (await fetch(${JSON.stringify(url)})).blob());
        const context = new OffscreenCanvas(60, 100).getContext('2d');
        context.drawImage(image, 0, 0, 60, 100);
        return [...context.getImageData(0, 0, 60, 100).data];
      })()`);
      const differenceOf = (first, second) =>
        first.reduce((sum, value, index) => sum + Math.abs(value - second[index]), 0) /
        first.length;
      const isBlack = (pixels, row) =>
        pixels
          .slice(row * 240, (row + 1) * 240)
          .every((value, index) => index % 4 === 3 || value < 40);

      // Original has no frame. Cinema has black bars at the top and bottom.
      for (const [style, hasBars] of [
        ['Original', false],
        ['Cinema', true],
      ]) {
        await guest.click(hasBars ? 'Tambah gambar' : 'Ambil gambar');
        await waitFor(
          () =>
            guest.run(
              `!!document.querySelector('.shutter') && !document.querySelector('.shutter').disabled`,
            ),
          'the camera to start',
        );
        const styles = await guest.run(
          `[...document.querySelectorAll('.preset .label')].map((label) => label.textContent)`,
        );
        assert.deepEqual(styles, ['Original', 'Cinema']);
        assert.equal(await guest.run(`!!document.querySelector('input[type="file"]')`), false);
        await guest.click(style);
        await guest.run(`document.querySelector('.shutter').click()`);
        await guest.shows(`Gaya · ${style}`);

        // The preview as the guest sees it, without the buttons on top.
        const clip = await guest.run(`(async () => {
        const sheet = document.head.appendChild(document.createElement('style'));
        sheet.textContent = '.topbar, .bottom { opacity: 0 } .stage { border-radius: 0 !important }';
        await document.querySelector('img.media').decode();
        await new Promise((resolve) => setTimeout(resolve, 300));
        const { x, y, width, height } = document.querySelector('.stage').getBoundingClientRect();
        return { x, y, width, height, scale: 1 };
      })()`);
        const { data } = await guest.call('Page.captureScreenshot', { format: 'png', clip });
        const seen = await readPixels(`data:image/png;base64,${data}`);

        await guest.click('Muat naik gambar');
        await guest.shows('1 daripada 1 dimuat naik');
        await guest.click('Lihat album saya');
        const [image, thumbnail] = await waitFor(
          () =>
            guest.run(`(() => {
            const photo = document.querySelector('a.photo');
            return photo && [photo.href, photo.querySelector('img').src];
          })()`),
          'the camera photo in the album',
        );
        for (const [name, url, longestSide] of [
          ['photo', image, 0],
          ['thumbnail', thumbnail, 480],
        ]) {
          const [width, height] = await sizeOf(guest, url);
          assert.ok(Math.abs(width / height - 390 / 640) < 0.01, `${name}: ${width} x ${height}`);
          assert.ok(!longestSide || height <= longestSide);
          const saved = await readPixels(url);
          const difference = differenceOf(saved, seen);
          assert.ok(
            difference < 4,
            `${style} ${name} differs from the preview by ${difference} of 255`,
          );
          assert.deepEqual([isBlack(saved, 2), isBlack(saved, 97)], [hasBars, hasBars]);
        }
      }
      const photos = await photosOf(couple, cameraEvent.id);
      assert.deepEqual(
        photos.map((photo) => [photo.source, photo.photo_filter]),
        [
          ['camera', 'original'],
          ['camera', 'cinema'],
        ],
      );

      await guest.goTo(`/e/${cameraEvent.slug}/gallery`);
      await guest.isAt(`/e/${cameraEvent.slug}/camera`);
    },
  );

  await t.test('the couple opens one album per guest, for their own events only', async () => {
    async function signIn(customer) {
      const tab = await openTab();
      await tab.goTo('/login');
      await tab.type('input[type="email"]', customer.credentials.email);
      await tab.type('input[type="password"]', customer.credentials.password);
      await tab.click('Log in');
      await tab.isAt('/couple/dashboard');
      return tab;
    }
    const [tab, outsider] = await Promise.all([signIn(couple), signIn(otherCouple)]);
    // The couple has several events. This is what choosing one on My events stores.
    await tab.run(`sessionStorage.setItem('vowed.couple-event', '${first.id}')`);
    await tab.goTo('/couple/album');
    await tab.shows('1 guest has shared');
    await tab.shows('3 photos');
    if (screenshots) {
      await sleep(500);
      const { data } = await tab.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(screenshots, 'couple-albums.png'), data, 'base64');
    }
    await tab.click('Galeri');
    const opened = await waitFor(
      () => tab.run(`document.querySelectorAll('a.photo img').length === 3 && location.pathname`),
      'the guest album',
    );
    await tab.shows('Galeri');
    const photo = await tab.run(`document.querySelector('a.photo').href`);
    assert.equal((await fetch(photo)).headers.get('content-type'), 'image/jpeg');

    await outsider.goTo(opened);
    await outsider.shows('no longer available');
    assert.equal(await outsider.run(`document.body.innerText.includes('Galeri')`), false);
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
      ['gallery', `${firstUrl}/gallery`],
      ['unavailable', '/e/no-such-event'],
      ['ended', `/e/${closed.slug}`],
    ]) {
      await lee.goTo(url);
      await lee.shows(
        name === 'unavailable' ? 'tidak tersedia' : name === 'gallery' ? 'Pilih gambar' : 'Sofea',
      );
      await sleep(500);
      const { data } = await lee.call('Page.captureScreenshot', { format: 'png' });
      await writeFile(path.join(screenshots, `${name}.png`), data, 'base64');
    }
  });

  await t.test('no page raised an unexpected error', () => assert.deepEqual(problems, []));
});
