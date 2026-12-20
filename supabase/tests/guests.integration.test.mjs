import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import {
  changeLocalDatabase,
  localUrl,
  queryLocalDatabase,
  readLocalKeys,
} from './local-supabase.mjs';

const newToken = () => randomBytes(32).toString('hex');

test('local guests and wishes', async (t) => {
  const { admin, couple, otherCouple, anonymous, trusted, createPackage, book, bookAndPublish } =
    await createEventFixtures(t, 'guests');
  const withWishes = await createPackage('Wishes', { features: ['invitation', 'wishes'] });
  const publish = (customer = couple) =>
    bookAndPublish(customer, { target_package_id: withWishes.id });

  const invitation = (event_slug) => anonymous.rpc('get_invitation', { event_slug }).single();
  const join = (event_slug, guest_token, guest_name = 'Aina') =>
    anonymous.rpc('join_event', { event_slug, guest_name, guest_token });
  const session = (guest_token) => anonymous.rpc('get_guest_session', { guest_token }).single();
  const sendWish = (guest_token, wish_message = 'Selamat pengantin baru', wish_id = randomUUID()) =>
    anonymous.rpc('send_wish', { guest_token, wish_id, wish_message });
  async function joinAs(slug, name) {
    const token = newToken();
    assert.equal((await join(slug, token, name)).error, null);
    return token;
  }
  const readGuests = (client, eventId) =>
    client.from('mst_guest').select('id, name').eq('event_id', eventId);
  const readWishes = (client, eventId) =>
    client.from('trn_wish').select('id, message, guest_id').eq('event_id', eventId);
  // Moves a published event into the past, which the API does not allow.
  const setEventDate = (eventId, days) =>
    changeLocalDatabase([
      `update public.mst_event set event_date = '${dateFromToday(days)}' where id = '${eventId}'`,
    ]);

  await t.test('an invitation link shows only what guests need', async () => {
    const { slug } = await publish();
    const { data, error } = await invitation(slug);
    assert.equal(error, null);
    assert.deepEqual(data, {
      event_name: 'Sanding',
      event_date: dateFromToday(30),
      start_time: '11:00:00',
      venue_name: 'Dewan Seri',
      venue_address: null,
      city: null,
      bride_name: 'Sofea',
      groom_name: 'Irfan',
      heading: null,
      welcome_message: 'Jemput datang',
      theme: 'ivory',
      decoration: 'arch',
      language: 'ms',
      contributions_end_on: dateFromToday(33),
      accepts_wishes: true,
      accepts_camera: false,
      accepts_gallery: false,
      photo_filters: ['original', 'cinema'],
    });
  });

  await t.test('a guest joins by name, can correct it, and can retry safely', async () => {
    const { id, slug } = await publish();
    const token = newToken();
    const joins = await Promise.all([1, 2, 3, 4].map(() => join(slug, token, '  Aina  ')));
    assert.ok(joins.every(({ error }) => error === null));
    assert.equal((await readGuests(couple.client, id)).data.length, 1);
    assert.deepEqual((await session(token)).data, {
      event_slug: slug,
      guest_name: 'Aina',
      wishes_sent: 0,
      photos_shared: 0,
      session_ends_on: dateFromToday(44),
    });

    assert.equal((await join(slug, token, 'Nur Aina')).error, null);
    assert.equal((await session(token)).data.guest_name, 'Nur Aina');
    assert.equal((await readGuests(couple.client, id)).data.length, 1);

    const [stored] = await queryLocalDatabase(
      `select encode(token_hash, 'hex') as hash from public.mst_guest where event_id = '${id}'`,
    );
    assert.equal(stored.hash, createHash('sha256').update(token).digest('hex'));
  });

  await t.test('names, tokens and wishes are validated', async () => {
    const { id, slug } = await publish();
    for (const name of [null, '', ' \n ', 'a'.repeat(41), 'Two\nlines']) {
      assert.equal((await join(slug, newToken(), name)).error?.code, '22023', `${name}`);
    }
    for (const token of [null, '', 'guess', newToken().toUpperCase(), `${newToken()}0`]) {
      assert.equal((await join(slug, token)).error?.code, '22023', `${token}`);
    }
    assert.equal((await readGuests(couple.client, id)).data.length, 0);

    const token = await joinAs(slug, '😀'.repeat(40));
    for (const message of [null, '', ' \n\t ', 'a'.repeat(501)]) {
      assert.equal((await sendWish(token, message)).error?.code, '22023');
    }
    assert.equal((await sendWish(token, 'Hi', null)).error?.code, '22023');
    const markup = `<script>alert(1)</script>\n${'a'.repeat(470)}`;
    assert.equal((await sendWish(token, `  ${markup} `)).error, null);
    const { data } = await readWishes(couple.client, id);
    assert.deepEqual(
      data.map((wish) => wish.message),
      [markup],
      'Text is stored as written and must be escaped when shown',
    );
  });

  await t.test('unavailable events all look the same to guests', async () => {
    const draft = await book(couple, { target_package_id: withWishes.id });
    const cancelled = await publish();
    const expired = await publish();
    const completed = await publish();
    const tokens = await Promise.all(
      [cancelled, expired, completed].map(({ slug }) => joinAs(slug, 'Early guest')),
    );
    const cancellation = await admin.client.rpc('cancel_event', {
      target_event_id: cancelled.id,
      change_reason: 'Wedding called off',
    });
    assert.equal(cancellation.error, null);
    await changeLocalDatabase([
      `update public.mst_event set event_date = '${dateFromToday(-15)}' where id = '${expired.id}'`,
      `update public.mst_event set completed_at = now() where id = '${completed.id}'`,
      `update public.mst_event set slug = 'draft-${draft}' where id = '${draft}'`,
    ]);

    const slugs = [`draft-${draft}`, cancelled.slug, expired.slug, completed.slug, 'missing', null];
    const errors = [];
    for (const slug of slugs) {
      errors.push((await invitation(slug)).error, (await join(slug, newToken())).error);
    }
    for (const error of errors) {
      assert.deepEqual(error, errors[0]);
      assert.equal(error.details, 'EVENT_NOT_FOUND');
    }
    for (const token of tokens) {
      assert.equal((await session(token)).error?.details, 'GUEST_SESSION_INVALID');
      assert.equal((await sendWish(token)).error?.details, 'GUEST_SESSION_INVALID');
    }
    assert.equal((await readGuests(couple.client, cancelled.id)).data.length, 1);
  });

  await t.test(
    'after the deadline a session still works, but nothing new is accepted',
    async () => {
      const { id, slug } = await publish();
      const token = await joinAs(slug);
      const wishId = randomUUID();
      assert.equal((await sendWish(token, 'In time', wishId)).error, null);

      await setEventDate(id, -3);
      assert.equal((await sendWish(token, 'On the last day')).error, null);

      await setEventDate(id, -4);
      assert.equal((await invitation(slug)).data.accepts_wishes, false);
      assert.equal((await session(token)).data.wishes_sent, 2);
      assert.equal((await join(slug, newToken())).error?.details, 'UPLOAD_PERIOD_ENDED');
      assert.equal((await sendWish(token)).error?.details, 'UPLOAD_PERIOD_ENDED');
      assert.equal(
        (await sendWish(token, 'In time', wishId)).error,
        null,
        'A retry still succeeds',
      );
      assert.equal((await readWishes(couple.client, id)).data.length, 2);

      await setEventDate(id, -14);
      assert.equal((await session(token)).error, null, 'The last day of retention is included');
      await setEventDate(id, -15);
      assert.equal((await session(token)).error?.details, 'GUEST_SESSION_INVALID');
    },
  );

  await t.test('wishes follow the package and the couple’s switch', async () => {
    const without = await bookAndPublish(couple);
    const photoGuest = await joinAs(without.slug);
    assert.equal((await invitation(without.slug)).data.accepts_wishes, false);
    assert.equal((await sendWish(photoGuest)).error?.details, 'NOT_IN_PACKAGE');

    const { id, slug } = await publish();
    const token = await joinAs(slug);
    const off = await couple.client
      .from('mst_event')
      .update({ wishes_enabled: false })
      .eq('id', id);
    assert.equal(off.error, null);
    assert.equal((await invitation(slug)).data.accepts_wishes, false);
    assert.equal((await sendWish(token)).error?.details, 'WISHES_DISABLED');
  });

  await t.test('a wish sent several times is stored once', async () => {
    const { id, slug } = await publish();
    const token = await joinAs(slug);
    const wishId = randomUUID();
    const sent = await Promise.all([1, 2, 3, 4, 5].map(() => sendWish(token, 'Tahniah', wishId)));
    assert.ok(sent.every(({ error }) => error === null));
    assert.equal((await readWishes(couple.client, id)).data.length, 1);

    const changed = await sendWish(token, 'Something else', wishId);
    assert.equal(changed.error?.details, 'WISH_ID_IN_USE');
    const otherGuest = await joinAs(slug);
    assert.equal((await sendWish(otherGuest, 'Tahniah', wishId)).error?.details, 'WISH_ID_IN_USE');
  });

  await t.test('a guest secret works for one event only', async () => {
    const first = await publish();
    const second = await publish(otherCouple);
    const token = await joinAs(first.slug, 'Aina');
    const otherToken = await joinAs(second.slug, 'Balqis');
    assert.equal((await join(second.slug, token)).error?.details, 'TOKEN_IN_USE');
    assert.equal((await sendWish(token, 'For the first')).error, null);
    assert.equal((await sendWish(otherToken, 'For the second')).error, null);

    assert.equal((await session(token)).data.guest_name, 'Aina');
    assert.equal((await session(otherToken)).data.event_slug, second.slug);
    for (const wrong of [newToken(), '', null]) {
      assert.equal((await session(wrong)).error?.details, 'GUEST_SESSION_INVALID');
    }

    for (const [customer, own, other, name, message] of [
      [couple, first, second, 'Aina', 'For the first'],
      [otherCouple, second, first, 'Balqis', 'For the second'],
    ]) {
      assert.deepEqual(
        (await readGuests(customer.client, own.id)).data.map((g) => g.name),
        [name],
      );
      assert.deepEqual(
        (await readWishes(customer.client, own.id)).data.map((wish) => wish.message),
        [message],
      );
      assert.deepEqual((await readGuests(customer.client, other.id)).data, []);
      assert.deepEqual((await readWishes(customer.client, other.id)).data, []);
    }
  });

  await t.test('guest data is unreachable except through the guest functions', async () => {
    const { id, slug } = await publish();
    const token = await joinAs(slug);
    assert.equal((await sendWish(token)).error, null);

    for (const client of [anonymous, trusted]) {
      for (const table of ['mst_guest', 'trn_wish', 'mst_event']) {
        assert.equal((await client.from(table).select('id')).error?.code, '42501');
      }
    }
    assert.deepEqual((await readGuests(admin.client, id)).data, []);
    assert.deepEqual((await readWishes(admin.client, id)).data, []);
    const hash = await couple.client.from('mst_guest').select('token_hash');
    assert.equal(hash.error?.code, '42501');

    const guestId = (await readGuests(couple.client, id)).data[0].id;
    for (const client of [anonymous, couple.client, admin.client]) {
      for (const attempt of [
        client.from('mst_guest').update({ name: 'Changed' }).eq('id', guestId),
        client.from('mst_guest').delete().eq('id', guestId),
        client.from('trn_wish').delete().eq('guest_id', guestId),
        client
          .from('trn_wish')
          .insert({ id: randomUUID(), event_id: id, guest_id: guestId, message: 'Forged' }),
        client.rpc('require_guest', { guest_token: token }),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }

    // A GET request would put the secret in the URL, where proxies and logs keep it.
    const { publishableKey } = await readLocalKeys();
    const url = `${localUrl}/rest/v1/rpc/get_guest_session?guest_token=${token}`;
    const response = await fetch(url, { headers: { apikey: publishableKey } });
    assert.equal(response.ok, false);
  });

  await t.test('abuse is slowed without limiting how many guests can join', async () => {
    const { id, slug } = await publish();
    const token = await joinAs(slug);
    const sent = await Promise.all(Array.from({ length: 13 }, (_, n) => sendWish(token, `${n}`)));
    assert.equal(sent.filter(({ error }) => error === null).length, 10);
    assert.ok(sent.every(({ error }) => !error || error.details === 'TOO_MANY_WISHES'));

    // 5,999 earlier guests and 1 recent one leave room for 999 more within ten minutes.
    const addGuests = (count, age) =>
      `insert into public.mst_guest (event_id, name, token_hash, created_at)
       select '${id}', 'Guest', sha256(convert_to(gen_random_uuid()::text, 'UTF8')), now() - interval '${age}'
       from generate_series(1, ${count})`;
    await changeLocalDatabase([addGuests(5999, '1 hour'), addGuests(998, '1 minute')]);
    const joins = await Promise.all([1, 2, 3, 4].map(() => join(slug, newToken())));
    assert.equal(joins.filter(({ error }) => error === null).length, 1);
    assert.ok(joins.every(({ error }) => !error || error.details === 'TOO_MANY_JOINS'));
    assert.equal(
      (await join(slug, token, 'Returning')).error,
      null,
      'Existing guests are unaffected',
    );

    await changeLocalDatabase([
      `update public.mst_guest set created_at = created_at - interval '11 minutes'
       where event_id = '${id}'`,
    ]);
    assert.equal((await join(slug, newToken())).error, null);
  });

  await t.test('guest calls wait for a cancellation in progress and then fail', async () => {
    const { id, slug } = await publish();
    const token = await joinAs(slug);
    let finished = false;
    const cancellation = changeLocalDatabase([
      `update public.mst_event set cancelled_at = now() where id = '${id}'`,
      'perform pg_sleep(2)',
    ]).finally(() => (finished = true));

    let last;
    do {
      const startedAt = performance.now();
      const { error } = await session(token);
      last = { error, waitedMs: performance.now() - startedAt };
    } while (!last.error && !finished);
    await cancellation;

    assert.equal(last.error?.details, 'GUEST_SESSION_INVALID');
    assert.ok(last.waitedMs > 1000, 'The call must not read the event as still open');
    assert.equal((await sendWish(token)).error?.details, 'GUEST_SESSION_INVALID');
    assert.deepEqual((await readWishes(couple.client, id)).data, []);
  });
});
