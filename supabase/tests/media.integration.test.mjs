import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import { changeLocalDatabase, localUrl, queryLocalDatabase } from './local-supabase.mjs';

const GIGABYTE = 1_000_000_000;

/** A file that starts like a JPEG. The server checks the type and size, not the picture. */
const jpeg = (size) => {
  const bytes = Buffer.alloc(size, 1);
  bytes.set([0xff, 0xd8, 0xff]);
  return bytes;
};

async function callMedia(action, body, method = 'POST') {
  const response = await fetch(`${localUrl}/functions/v1/guest-media`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify({ action, ...body }) : undefined,
  });
  return { status: response.status, body: await response.json() };
}

test('local guest photos', async (t) => {
  const {
    admin,
    couple,
    otherCouple,
    anonymous,
    trusted,
    createPackage,
    book,
    bookAndPublish,
    signInAs,
  } = await createEventFixtures(t, 'media');
  const complete = await createPackage('Media', {
    features: ['invitation', 'camera', 'gallery_upload'],
  });
  const publish = (customer = couple, changes = {}) =>
    bookAndPublish(customer, { target_package_id: complete.id, ...changes });

  async function joinAs(slug, guest_name = 'Aina') {
    const guest_token = randomBytes(32).toString('hex');
    const { error } = await anonymous.rpc('join_event', {
      event_slug: slug,
      guest_name,
      guest_token,
    });
    assert.equal(error, null);
    return guest_token;
  }
  const reserve = (guest_token, changes = {}) =>
    callMedia('reserve', {
      guest_token,
      media_id: randomUUID(),
      source: 'camera',
      photo_filter: 'original',
      mime_type: 'image/jpeg',
      size_bytes: 2000,
      thumbnail_size_bytes: 500,
      ...changes,
    });
  const confirm = (guest_token, media_id) => callMedia('confirm', { guest_token, media_id });
  const list = (guest_token, before_media_id) =>
    callMedia('list', { guest_token, before_media_id });
  const put = (target, body, contentType = 'image/jpeg') =>
    fetch(
      `${localUrl}/storage/v1/object/upload/sign/event-photo/${target.path}?token=${target.token}`,
      { method: 'PUT', headers: { 'Content-Type': contentType }, body },
    );

  /** Shares one photo the way the app does, and returns its ID. */
  async function share(guestToken, changes = {}) {
    const media_id = randomUUID();
    const { status, body } = await reserve(guestToken, { media_id, ...changes });
    assert.equal(status, 200, JSON.stringify(body));
    const uploads = await Promise.all([
      put(body.original, jpeg(2000)),
      put(body.thumbnail, jpeg(500)),
    ]);
    assert.ok(uploads.every(({ ok }) => ok));
    assert.deepEqual(await confirm(guestToken, media_id), {
      status: 200,
      body: { status: 'uploaded' },
    });
    return media_id;
  }
  const expectFailure = (result, status, code) =>
    assert.deepEqual([result.status, result.body.code], [status, code]);
  const changeEvent = (id, changes) =>
    changeLocalDatabase([`update public.mst_event set ${changes} where id = '${id}'`]);

  await t.test('a shared photo is private to its guest and the couple', async () => {
    const { id, slug } = await publish();
    const other = await publish(otherCouple);
    const [aina, otherAina] = await Promise.all([joinAs(slug), joinAs(slug)]);
    const mediaId = await share(aina, { photo_filter: 'cinema' });

    const { body } = await list(aina);
    assert.equal(body.media.length, 1);
    assert.deepEqual([body.media[0].id, body.media[0].kind], [mediaId, 'photo']);
    assert.equal(body.has_more, false);
    const photo = await fetch(localUrl + body.media[0].original);
    assert.equal(photo.headers.get('content-type'), 'image/jpeg');
    assert.equal((await photo.arrayBuffer()).byteLength, 2000);
    assert.equal((await fetch(localUrl + body.media[0].thumbnail)).status, 200);

    // Another guest with the same name sees nothing, and cannot use the ID.
    assert.deepEqual((await list(otherAina)).body, { media: [], has_more: false });
    expectFailure(await confirm(otherAina, mediaId), 404, 'MEDIA_NOT_FOUND');
    expectFailure(await reserve(otherAina, { media_id: mediaId }), 409, 'MEDIA_ID_IN_USE');

    const path = `${id}/${mediaId}/original`;
    const download = (client) => client.storage.from('event-photo').download(path);
    const rowsFor = (client) => client.from('trn_media').select('id').eq('event_id', id);
    assert.equal((await download(couple.client)).data.size, 2000);
    assert.equal((await rowsFor(couple.client)).data.length, 1);
    for (const outsider of [otherCouple.client, anonymous, admin.client]) {
      assert.notEqual((await download(outsider)).error, null);
      assert.equal((await rowsFor(outsider)).data?.length ?? 0, 0);
    }
    const publicUrl = `${localUrl}/storage/v1/object/public/event-photo/${path}`;
    assert.equal((await fetch(publicUrl)).ok, false);
    assert.notEqual(id, other.id);
  });

  await t.test('files reach storage only through a reservation', async () => {
    const { id, slug } = await publish();
    const aina = await joinAs(slug);
    for (const client of [anonymous, couple.client, otherCouple.client]) {
      const path = `${id}/${randomUUID()}/original`;
      const bucket = client.storage.from('event-photo');
      const options = { contentType: 'image/jpeg' };
      assert.notEqual((await bucket.upload(path, jpeg(10), options)).error, null);
      assert.notEqual((await bucket.createSignedUploadUrl(path)).error, null);
    }
    const mediaId = await share(aina);
    const removed = await couple.client.storage
      .from('event-photo')
      .remove([`${id}/${mediaId}/original`]);
    assert.equal(removed.data?.length ?? 0, 0);

    // The functions behind the Edge Function are not open to browsers.
    const calls = [
      ['confirm_upload', { files_are_valid: true, actual_size_bytes: 1 }],
      ['find_guest_upload', {}],
      ['list_guest_media', { page_limit: 10 }],
    ];
    for (const [name, parameters] of calls) {
      for (const client of [anonymous, couple.client]) {
        const { error } = await client.rpc(name, {
          guest_token: aina,
          ...(name === 'list_guest_media' ? {} : { media_id: mediaId }),
          ...(name === 'confirm_upload' ? { actual_thumbnail_size_bytes: 1 } : {}),
          ...parameters,
        });
        assert.equal(error?.code, '42501', name);
      }
    }
    const insert = await couple.client.from('trn_media').insert({ id: randomUUID() });
    assert.equal(insert.error.code, '42501');
  });

  await t.test('a lost answer can be retried at every step without a second photo', async () => {
    const { slug } = await publish();
    const aina = await joinAs(slug);
    const media_id = randomUUID();
    const [first, second] = [await reserve(aina, { media_id }), await reserve(aina, { media_id })];
    assert.equal(second.body.status, 'reserved');

    expectFailure(await confirm(aina, media_id), 409, 'FILES_MISSING');
    assert.ok((await put(first.body.original, jpeg(2000))).ok);
    expectFailure(await confirm(aina, media_id), 409, 'FILES_MISSING');

    // The original arrived, so only the thumbnail needs a link.
    const resumed = await reserve(aina, { media_id });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.original, null);
    assert.ok((await put(resumed.body.thumbnail, jpeg(500))).ok);

    const confirmations = await Promise.all([1, 2, 3].map(() => confirm(aina, media_id)));
    assert.ok(confirmations.every(({ body }) => body.status === 'uploaded'));
    assert.deepEqual((await reserve(aina, { media_id })).body, { status: 'uploaded' });
    assert.equal((await list(aina)).body.media.length, 1);

    // An old link cannot replace the checked file.
    assert.equal((await put(second.body.original, jpeg(1999))).ok, false);
  });

  await t.test('files that differ from the reservation are refused', async () => {
    const { slug } = await publish();
    const aina = await joinAs(slug);
    async function shareFiles(original, thumbnail) {
      const media_id = randomUUID();
      const { body } = await reserve(aina, { media_id });
      assert.ok((await put(body.original, original)).ok);
      assert.ok((await put(body.thumbnail, thumbnail)).ok);
      return { media_id, result: await confirm(aina, media_id) };
    }
    const disguised = await shareFiles(Buffer.from('<html>not a photo</html>'), jpeg(500));
    expectFailure(disguised.result, 422, 'FILE_REJECTED');
    expectFailure((await shareFiles(jpeg(2001), jpeg(500))).result, 422, 'FILE_REJECTED');
    expectFailure((await shareFiles(jpeg(2000), jpeg(501))).result, 422, 'FILE_REJECTED');
    expectFailure(await confirm(aina, disguised.media_id), 422, 'FILE_REJECTED');
    expectFailure(await reserve(aina, { media_id: disguised.media_id }), 409, 'MEDIA_ID_IN_USE');
    assert.equal((await list(aina)).body.media.length, 0);

    // Storage itself refuses other types and files over 5 MB.
    const { body } = await reserve(aina);
    assert.equal((await put(body.original, jpeg(10), 'image/svg+xml')).ok, false);
    assert.equal((await put(body.original, jpeg(5_000_001))).ok, false);
  });

  await t.test('the package and the couple decide what may be shared', async () => {
    const cameraOnly = await createPackage('Camera only');
    const { id, slug } = await publish(couple, { target_package_id: cameraOnly.id });
    const aina = await joinAs(slug);
    expectFailure(await reserve(aina, { source: 'gallery' }), 403, 'NOT_IN_PACKAGE');
    expectFailure(await reserve(aina, { source: 'scanner' }), 403, 'NOT_IN_PACKAGE');
    expectFailure(await reserve(aina, { photo_filter: 'postcard' }), 403, 'NOT_IN_PACKAGE');
    for (const mime_type of ['image/heic', 'image/png', 'video/mp4', null]) {
      expectFailure(await reserve(aina, { mime_type }), 415, 'UNSUPPORTED_TYPE');
    }
    expectFailure(await reserve(aina, { size_bytes: 5_000_001 }), 413, 'FILE_TOO_LARGE');
    expectFailure(await reserve(aina, { thumbnail_size_bytes: 200_001 }), 413, 'FILE_TOO_LARGE');
    for (const changes of [
      { size_bytes: 0 },
      { size_bytes: 'many' },
      { media_id: 'x' },
      { media_id: null },
      { photo_filter: 'unknown' },
    ]) {
      expectFailure(await reserve(aina, changes), 400, 'INVALID_INPUT');
    }

    const acceptsPhotos = async () => {
      const { data } = await anonymous.rpc('get_invitation', { event_slug: slug }).single();
      return [data.accepts_camera, data.accepts_gallery, data.photo_filters];
    };
    assert.deepEqual(await acceptsPhotos(), [true, false, ['original', 'cinema']]);
    await changeEvent(id, 'uploads_enabled = false');
    expectFailure(await reserve(aina), 409, 'UPLOADS_DISABLED');
    assert.deepEqual(await acceptsPhotos(), [false, false, ['original', 'cinema']]);
  });

  await t.test('simultaneous uploads cannot exceed the album storage', async () => {
    const { id, slug } = await publish();
    const guests = await Promise.all([1, 2, 3, 4].map(() => joinAs(slug)));
    const limit = `select allocation_gb from public.cfg_event_storage where event_id = '${id}'`;
    const [{ allocation_gb: gigabytes }] = await queryLocalDatabase(limit);
    // Fill the album until exactly three 2,500-byte photos fit.
    const filler = `select gen_random_uuid(), event_id, id, 'camera', 'image/jpeg', 'uploaded', now(),
      ${GIGABYTE} - 1, 1 from public.mst_guest, generate_series(1, ${gigabytes})
      where event_id = '${id}' and name = 'Filler'`;
    await joinAs(slug, 'Filler');
    const columns =
      'id, event_id, guest_id, source, mime_type, status, uploaded_at, size_bytes, thumbnail_size_bytes';
    await changeLocalDatabase([
      `insert into public.trn_media (${columns}) ${filler}`,
      `update public.trn_media set size_bytes = size_bytes - 7500 where id = (
        select id from public.trn_media where event_id = '${id}' limit 1)`,
    ]);

    const results = await Promise.all([...guests, ...guests].map((token) => reserve(token)));
    const refused = results.filter(({ status }) => status !== 200);
    assert.equal(refused.length, 5);
    refused.forEach((result) => expectFailure(result, 409, 'ALBUM_FULL'));

    // Abandoned reservations give their space back, but only after their links expire.
    await changeLocalDatabase([
      `update public.trn_media set created_at = now() - interval '4 hours'
       where event_id = '${id}' and status = 'reserved'`,
    ]);
    assert.equal((await reserve(guests[0])).status, 200);
  });

  await t.test('an expired reservation must be made again before it can finish', async () => {
    const { id, slug } = await publish();
    const aina = await joinAs(slug);
    const media_id = randomUUID();
    const { body } = await reserve(aina, { media_id });
    await Promise.all([put(body.original, jpeg(2000)), put(body.thumbnail, jpeg(500))]);
    await changeLocalDatabase([
      `update public.trn_media set created_at = now() - interval '4 hours' where event_id = '${id}'`,
    ]);
    expectFailure(await confirm(aina, media_id), 409, 'RESERVATION_EXPIRED');
    const again = await reserve(aina, { media_id });
    assert.deepEqual([again.body.original, again.body.thumbnail], [null, null]);
    assert.equal((await confirm(aina, media_id)).body.status, 'uploaded');
  });

  await t.test('one guest cannot hold unlimited open uploads', async () => {
    const { slug } = await publish();
    const aina = await joinAs(slug);
    const results = await Promise.all(Array.from({ length: 21 }, () => reserve(aina)));
    const refused = results.filter(({ status }) => status !== 200);
    assert.equal(refused.length, 1);
    expectFailure(refused[0], 429, 'TOO_MANY_UPLOADS');
    assert.equal((await reserve(await joinAs(slug))).status, 200);
  });

  await t.test('deadlines, cancellation and bad sessions are enforced', async () => {
    const { id, slug } = await publish();
    const aina = await joinAs(slug);
    const mediaId = await share(aina);
    const path = `${id}/${mediaId}/original`;
    const coupleSees = async () => {
      const rows = await couple.client.from('trn_media').select('id').eq('event_id', id);
      const file = await couple.client.storage.from('event-photo').download(path);
      return [rows.data.length, file.error === null];
    };

    const started = randomUUID();
    const { body } = await reserve(aina, { media_id: started });
    await changeEvent(id, `event_date = '${dateFromToday(-4)}'`);
    expectFailure(await reserve(aina), 409, 'UPLOAD_PERIOD_ENDED');
    // A photo that started in time may finish, and the album stays open.
    await Promise.all([put(body.original, jpeg(2000)), put(body.thumbnail, jpeg(500))]);
    assert.equal((await confirm(aina, started)).body.status, 'uploaded');
    assert.equal((await list(aina)).body.media.length, 2);

    await changeEvent(id, `event_date = '${dateFromToday(-30)}'`);
    expectFailure(await list(aina), 401, 'GUEST_SESSION_INVALID');
    assert.deepEqual(await coupleSees(), [0, false]);

    const cancelled = await publish();
    const guest = await joinAs(cancelled.slug);
    const { error } = await admin.client.rpc('cancel_event', {
      target_event_id: cancelled.id,
      change_reason: 'Test',
    });
    assert.equal(error, null);
    for (const attempt of [reserve(guest), list(guest), list('0'.repeat(64)), list('short')]) {
      expectFailure(await attempt, 401, 'GUEST_SESSION_INVALID');
    }

    expectFailure(await callMedia('remove', { guest_token: aina }), 400, 'INVALID_INPUT');
    expectFailure(await callMedia('constructor', { guest_token: aina }), 400, 'INVALID_INPUT');
    expectFailure(await callMedia('list', {}), 400, 'INVALID_INPUT');
    expectFailure(await callMedia('list', {}, 'GET'), 405, 'METHOD_NOT_ALLOWED');
  });

  await t.test('an issued token opens nothing after the couple is deactivated', async () => {
    const customer = await signInAs('COUPLE', 'deactivated');
    const { client } = customer;
    const { id, slug } = await publish(customer);
    const draftId = await book(customer, { new_event_name: 'Draft' });
    const guest = await joinAs(slug);
    const mediaId = await share(guest);
    await changeEvent(id, "features = array_append(features, 'wishes')");
    const wish = { guest_token: guest, wish_id: randomUUID(), wish_message: 'Tahniah' };
    assert.equal((await anonymous.rpc('send_wish', wish)).error, null);
    const request = {
      customer_id: customer.id,
      event_name: 'Nikah',
      event_date: dateFromToday(60),
      venue_name: 'Dewan Seri',
      expected_attendance: 200,
    };
    const saved = await client.from('trn_booking_request').insert(request).select('id').single();
    assert.equal(saved.error, null);

    const files = client.storage.from('event-photo');
    const path = `${id}/${mediaId}/original`;
    const tables = [
      'mst_profile',
      'mst_event',
      'trn_booking_request',
      'mst_guest',
      'trn_wish',
      'trn_media',
    ];
    const visible = async () => {
      const counts = {};
      for (const table of tables) {
        const { data, error } = await client.from(table).select('created_at');
        assert.equal(error, null, table);
        counts[table] = data.length;
      }
      const albums = await client.rpc('list_guest_albums', { target_event_id: id });
      counts.albums = albums.data.length;
      counts.file = (await files.download(path)).data ? 1 : 0;
      counts.link = (await files.createSignedUrl(path, 60)).data ? 1 : 0;
      return counts;
    };
    const before = await visible();
    assert.ok(
      Object.values(before).every((count) => count > 0),
      JSON.stringify(before),
    );

    const { data: session } = await client.auth.getSession();
    const deactivation = { customer_id: customer.id, active: false };
    assert.equal((await admin.client.rpc('set_customer_active', deactivation)).error, null);
    const { data: unchanged } = await client.auth.getSession();
    assert.equal(unchanged.session.access_token, session.session.access_token);

    const after = await visible();
    assert.ok(
      Object.values(after).every((count) => count === 0),
      JSON.stringify(after),
    );
    const edit = await client.from('mst_event').update({ heading: 'X' }).eq('id', id).select('id');
    assert.deepEqual(edit.data, []);
    const insert = await client.from('trn_booking_request').insert(request);
    assert.equal(insert.error?.code, '42501');
    const published = await client.rpc('publish_event', { target_event_id: draftId });
    assert.equal(published.error?.details, 'EVENT_NOT_FOUND');
    const withdrawal = { target_request_id: saved.data.id };
    const withdrawn = await client.rpc('withdraw_booking_request', withdrawal);
    assert.equal(withdrawn.error?.details, 'REQUEST_NOT_OPEN');
    assert.ok((await client.auth.getUser()).error);
    const password = randomBytes(24).toString('base64url');
    assert.ok((await client.auth.updateUser({ password })).error);

    // Guests are not affected.
    assert.equal((await list(guest)).body.media.length, 1);
  });

  await t.test('albums are paged, and guests who share a name stay separate', async () => {
    const { id, slug } = await publish();
    const [aina, otherAina, zul] = await Promise.all([
      joinAs(slug, 'Aina'),
      joinAs(slug, 'Aina'),
      joinAs(slug, 'Zul'),
    ]);
    await joinAs(slug, 'No photos');
    await Promise.all([share(aina), share(otherAina), share(zul)]);
    assert.equal((await reserve(zul)).status, 200);
    // 40 more rows for Aina. Every four share one upload time, so paging must also use the ID.
    const [{ guest_id: ainaId }] = await queryLocalDatabase(
      `select guest_id from public.trn_media where id = '${(await list(aina)).body.media[0].id}'`,
    );
    await changeLocalDatabase([
      `insert into public.trn_media
         (id, event_id, guest_id, source, mime_type, status, uploaded_at, size_bytes, thumbnail_size_bytes)
       select gen_random_uuid(), '${id}', '${ainaId}', 'camera', 'image/jpeg', 'uploaded',
         now() - (number / 4) * interval '1 minute', 10, 10 from generate_series(4, 43) as number`,
    ]);

    const first = (await list(aina)).body;
    const second = (await list(aina, first.media.at(-1).id)).body;
    assert.deepEqual([first.media.length, first.has_more], [30, true]);
    assert.deepEqual([second.media.length, second.has_more], [11, false]);
    const ids = [...first.media, ...second.media].map((media) => media.id);
    assert.equal(new Set(ids).size, 41);
    const session = await anonymous.rpc('get_guest_session', { guest_token: aina }).single();
    assert.equal(session.data.photos_shared, 41);

    const albums = (client, parameters = {}) =>
      client.rpc('list_guest_albums', { target_event_id: id, ...parameters });
    const { data } = await albums(couple.client);
    assert.deepEqual(
      data.map((album) => [album.guest_name, album.photo_count, album.video_count]).sort(),
      [
        ['Aina', 1, 0],
        ['Aina', 41, 0],
        ['Zul', 1, 0],
      ],
    );
    assert.equal(new Set(data.map((album) => album.guest_id)).size, 3);
    const largest = data.find((album) => album.photo_count === 41);
    assert.equal(largest.preview_folders.length, 3);
    assert.ok(largest.preview_folders.every((folder) => folder.startsWith(`${id}/`)));

    const page = await albums(couple.client, { page_limit: 2, page_offset: 2 });
    assert.deepEqual(
      page.data.map((album) => [album.guest_name, album.total_albums]),
      [['Zul', 3]],
    );
    assert.deepEqual((await albums(otherCouple.client)).data, []);
    assert.deepEqual((await albums(admin.client)).data, []);
    assert.equal((await albums(anonymous)).error.code, '42501');
    assert.equal((await albums(couple.client, { page_limit: 1000 })).error.code, '22023');

    // A guest with photos cannot be deleted before the files are.
    const deleted = await trusted.from('mst_guest').delete().eq('id', ainaId);
    assert.notEqual(deleted.error, null);
  });
});
