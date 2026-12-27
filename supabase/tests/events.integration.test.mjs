import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { INVITATION, createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import {
  changeLocalDatabase,
  clientOptions,
  localUrl,
  queryLocalDatabase,
  readLocalKeys,
} from './local-supabase.mjs';

test('local bookings, events and upgrades', async (t) => {
  const {
    admin,
    couple,
    otherCouple,
    anonymous,
    trusted,
    basic,
    createPackage,
    bookingFor,
    paymentFor,
    record,
    book,
    bookAndPublish,
    readEvent,
    historyOf,
    signInAs,
  } = await createEventFixtures(t, 'events');
  // Better in most ways, but with a shorter upload period and without the cinema filter.
  const premium = await createPackage('Premium', {
    upload_days: 1,
    retention_days: 90,
    features: ['invitation', 'camera', 'wishes'],
    themes: ['rose'],
    photo_filters: ['original', 'heritage'],
    storage_allocation_gb: 60,
  });

  const upgrade = (client, eventId, packageId = premium.id, amount = 3000) =>
    client.rpc('upgrade_event', {
      target_event_id: eventId,
      target_package_id: packageId,
      paid_amount_sen: amount,
      paid_reference: `UPGRADE-${eventId}`,
      paid_on: dateFromToday(0),
    });

  await t.test('only an Admin can book, upgrade, extend or move an event', async () => {
    const eventId = await book(couple);
    for (const client of [anonymous, couple.client, trusted]) {
      for (const attempt of [
        client.rpc('create_booking_request', bookingFor(couple)),
        client.rpc('confirm_booking_payment', await paymentFor(randomUUID())),
        upgrade(client, eventId),
        client.rpc('extend_event', {
          target_event_id: eventId,
          change_reason: 'More',
          new_storage_gb: 99,
        }),
        client.rpc('update_event_date', {
          target_event_id: eventId,
          new_event_date: dateFromToday(60),
          change_reason: 'Later',
        }),
        client.rpc('decline_booking_request', {
          target_request_id: randomUUID(),
          change_reason: 'No',
        }),
        client.rpc('correct_request_package', {
          target_request_id: randomUUID(),
          new_package_id: basic.id,
        }),
        client.rpc('cancel_event', { target_event_id: eventId, change_reason: 'Stop' }),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
    const event = await readEvent(eventId);
    assert.equal(event.trn_event_purchase.length, 1);
    assert.equal(event.cfg_event_storage.allocation_gb, 10);
    assert.equal(event.status, 'draft');
  });

  await t.test('a booking that a couple sends becomes one event', async () => {
    const onSale = await createPackage('On sale', { status: 'active' });
    const { target_customer_id, ...details } = bookingFor(couple, {
      target_package_id: onSale.id,
      new_event_name: 'Nikah',
    });
    const send = async () => {
      const { data, error } = await couple.client.rpc('submit_booking_request', details);
      assert.equal(error, null);
      return { target_request_id: data };
    };
    const asAdmin = (name, parameters) => admin.client.rpc(name, parameters);

    const sent = await send();
    const payment = await paymentFor(sent.target_request_id);
    const early = await asAdmin('confirm_booking_payment', payment);
    assert.equal(early.error?.details, 'REQUEST_NOT_APPROVED');
    const { reviewed_version } = payment;
    const approval = await asAdmin('approve_booking_request', { ...sent, reviewed_version });
    assert.equal(approval.error, null);

    const attempts = await Promise.all(
      [1, 2, 3].map(() => asAdmin('confirm_booking_payment', payment)),
    );
    const booked = attempts.filter(({ error }) => error === null);
    assert.equal(booked.length, 1);
    assert.equal((await readEvent(booked[0].data)).customer_id, target_customer_id);

    const declined = { ...(await send()), change_reason: 'Fully booked' };
    assert.equal((await asAdmin('decline_booking_request', declined)).error, null);
    const again = await asAdmin('decline_booking_request', declined);
    assert.equal(again.error?.details, 'REQUEST_NOT_OPEN');

    const withdrawn = await send();
    const byOther = await otherCouple.client.rpc('withdraw_booking_request', withdrawn);
    assert.equal(byOther.error?.details, 'REQUEST_NOT_OPEN');
    assert.equal((await couple.client.rpc('withdraw_booking_request', withdrawn)).error, null);
  });

  await t.test('bookings need a couple, a package that is for sale and a reference', async () => {
    const inactive = await createPackage('Inactive', { status: 'inactive' });
    for (const [changes, code] of [
      [{ target_customer_id: admin.id }, 'CUSTOMER_NOT_FOUND'],
      [{ target_package_id: inactive.id }, 'PACKAGE_UNAVAILABLE'],
    ]) {
      const booking = bookingFor(couple, changes);
      const result = await admin.client.rpc('create_booking_request', booking);
      assert.equal(result.error?.details, code);
    }
    const unpaid = await paymentFor(await record(couple), { paid_reference: ' ' });
    const refused = await admin.client.rpc('confirm_booking_payment', unpaid);
    assert.equal(refused.error?.code, '23514');
    // Closes the booking, because the next tests use the same name and date.
    const paid = await admin.client.rpc('confirm_booking_payment', {
      ...unpaid,
      paid_reference: `REF-${randomUUID()}`,
    });
    assert.equal(paid.error, null);
  });

  await t.test('editing a package does not change a sold event', async () => {
    const changing = await createPackage('Changing');
    const eventId = await book(couple, { target_package_id: changing.id });
    const before = await readEvent(eventId);
    const edit = await admin.client
      .from('cfg_package')
      .update({
        upload_days: 0,
        retention_days: 1,
        features: ['invitation', 'qr', 'download'],
        themes: ['rose'],
        photo_filters: ['original'],
        storage_allocation_gb: 1,
        status: 'inactive',
      })
      .eq('id', changing.id);
    assert.equal(edit.error, null);
    assert.deepEqual(await readEvent(eventId), before);
  });

  await t.test('an event keeps the printed invitations that were agreed', async () => {
    const printed = await createPackage('Printed', { printed_invitations: 20 });
    const requestId = await record(couple, { target_package_id: printed.id });
    const edit = await admin.client
      .from('cfg_package')
      .update({ printed_invitations: 30 })
      .eq('id', printed.id);
    assert.equal(edit.error, null);
    const paid = await admin.client.rpc('confirm_booking_payment', await paymentFor(requestId));
    assert.equal(paid.error, null);
    const event = await readEvent(paid.data);
    assert.equal(event.printed_invitations, 20);
    assert.equal(event.trn_event_purchase[0].entitlements.printed_invitations, 20);
  });

  await t.test('a booking from before printed invitations can be paid', async () => {
    const requestId = await record(couple);
    await changeLocalDatabase([
      `update public.trn_booking_request
         set package_snapshot = package_snapshot - 'printed_invitations' where id = '${requestId}'`,
    ]);
    const paid = await admin.client.rpc('confirm_booking_payment', await paymentFor(requestId));
    assert.equal(paid.error, null);
    assert.equal((await readEvent(paid.data)).printed_invitations, 0);
  });

  await t.test('an upgrade gives the higher number of printed invitations', async () => {
    const [few, many] = [
      await createPackage('Cards 20', { printed_invitations: 20 }),
      await createPackage('Cards 50', { printed_invitations: 50 }),
    ];
    const eventId = await book(couple, { target_package_id: few.id });
    // The packages differ only in their printed invitations.
    assert.equal((await upgrade(admin.client, eventId, many.id)).error, null);
    assert.equal((await readEvent(eventId)).printed_invitations, 50, 'Not 70');
    const fewer = await upgrade(admin.client, eventId, few.id);
    assert.equal(fewer.error?.details, 'NOTHING_TO_UPGRADE');
    assert.equal((await readEvent(eventId)).printed_invitations, 50);
  });

  await t.test('couples see only their own events, and never storage or purchases', async () => {
    const eventId = await book(couple);
    const own = await couple.client.from('mst_event').select('customer_id');
    assert.ok(own.data.length > 0 && own.data.every((event) => event.customer_id === couple.id));
    assert.deepEqual(
      (await otherCouple.client.from('mst_event').select('id').eq('id', eventId)).data,
      [],
    );
    for (const table of ['cfg_event_storage', 'trn_event_purchase']) {
      assert.deepEqual((await couple.client.from(table).select('*')).data, []);
    }
    for (const table of [
      'mst_event',
      'trn_booking_request',
      'cfg_event_storage',
      'trn_event_purchase',
    ]) {
      assert.equal((await anonymous.from(table).select('*')).error?.code, '42501');
      assert.equal((await trusted.from(table).select('*')).error?.code, '42501');
    }
  });

  await t.test('nobody can edit entitlements, purchases or history through the API', async () => {
    const eventId = await book(couple);
    for (const { client } of [couple, admin]) {
      for (const changes of [
        { retention_days: 999 },
        { upload_days: 999 },
        { features: ['video'] },
        { event_date: dateFromToday(300) },
        { package_id: premium.id },
        { published_at: new Date().toISOString() },
        { customer_id: otherCouple.id },
      ]) {
        const update = await client.from('mst_event').update(changes).eq('id', eventId);
        assert.equal(update.error?.code, '42501', JSON.stringify(changes));
      }
      for (const attempt of [
        client.from('cfg_event_storage').update({ allocation_gb: 999 }).eq('event_id', eventId),
        client.from('trn_event_purchase').update({ amount_sen: 0 }).eq('event_id', eventId),
        client.from('trn_event_purchase').delete().eq('event_id', eventId),
        client.from('mst_event').delete().eq('id', eventId),
        client.from('aud_activity_log').select('id'),
        client.from('aud_activity_log').delete().gt('id', 0),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
    const theme = await couple.client.from('mst_event').update({ theme: 'rose' }).eq('id', eventId);
    assert.equal(theme.error?.code, '23514', 'A theme outside the package is rejected');
  });

  await t.test('a couple publishes a complete event once', async () => {
    const eventId = await book(couple);
    const publish = (client) => client.rpc('publish_event', { target_event_id: eventId });
    assert.equal((await publish(otherCouple.client)).error?.details, 'EVENT_NOT_FOUND');
    assert.equal((await publish(couple.client)).error?.details, 'EVENT_NOT_READY');

    const edit = await couple.client.from('mst_event').update(INVITATION).eq('id', eventId);
    assert.equal(edit.error, null);
    const results = await Promise.all([1, 2, 3, 4].map(() => publish(couple.client)));
    assert.ok(results.every(({ error }) => error === null));
    assert.equal(new Set(results.map(({ data }) => data)).size, 1);
    assert.match(results[0].data, /^sofea-irfan-[0-9a-f]{10}$/);

    const cleared = await couple.client
      .from('mst_event')
      .update({ bride_name: '' })
      .eq('id', eventId);
    assert.equal(cleared.error?.code, '23514', 'A published invitation stays complete');
    const published = (await historyOf(eventId)).filter((row) => row.action === 'event_published');
    assert.equal(published.length, 1);
  });

  await t.test(
    'a couple edits a published invitation on the same link until cancellation',
    async () => {
      const { id, slug } = await bookAndPublish(couple);
      const save = (customer, changes) =>
        customer.client.from('mst_event').update(changes).eq('id', id).select('slug').maybeSingle();
      const invitation = async () =>
        (await anonymous.rpc('get_invitation', { event_slug: slug })).data;

      const edit = await save(couple, { welcome_message: 'Jumpa di sana', decoration: 'plain' });
      assert.deepEqual(edit, { ...edit, error: null, data: { slug } });
      const [seen] = await invitation();
      assert.equal(seen.welcome_message, 'Jumpa di sana');
      assert.equal(seen.decoration, 'plain');

      // A row that the policy hides is skipped, so nothing comes back.
      assert.equal((await save(otherCouple, { welcome_message: 'Not mine' })).data, null);
      const cancel = { target_event_id: id, change_reason: 'Test' };
      assert.equal((await admin.client.rpc('cancel_event', cancel)).error, null);
      const late = await save(couple, { welcome_message: 'Too late' });
      assert.deepEqual([late.data, late.error], [null, null]);
      assert.equal(await invitation(), null);
    },
  );

  await t.test('a paid upgrade of a published event only adds entitlements', async () => {
    const eventId = await book(couple);
    await couple.client.from('mst_event').update(INVITATION).eq('id', eventId);
    const published = await couple.client.rpc('publish_event', { target_event_id: eventId });
    assert.equal(published.error, null);
    const before = await readEvent(eventId);

    assert.equal((await upgrade(admin.client, eventId, premium.id, 0)).error?.code, '23514');
    assert.equal((await readEvent(eventId)).retention_days, 14, 'An unpaid upgrade is undone');

    const results = await Promise.all(
      Array.from({ length: 6 }, () => upgrade(admin.client, eventId)),
    );
    assert.equal(results.filter(({ error }) => error === null).length, 1);
    assert.ok(
      results.every(({ error }) => error === null || error.details === 'NOTHING_TO_UPGRADE'),
    );

    const after = await readEvent(eventId);
    assert.equal(after.package_name, premium.name);
    assert.equal(after.status, 'published');
    assert.equal(after.slug, before.slug);
    assert.equal(after.upload_days, 3, 'The longer upload period is kept');
    assert.equal(after.uploads_end_on, before.uploads_end_on);
    assert.equal(after.retention_days, 90);
    assert.equal(after.retention_ends_on, dateFromToday(120));
    assert.equal(after.cfg_event_storage.allocation_gb, 60);
    assert.deepEqual(after.features, ['invitation', 'qr', 'camera', 'wishes', 'download']);
    assert.deepEqual(after.themes, ['rose', 'ivory']);
    assert.deepEqual(after.photo_filters, ['original', 'heritage', 'cinema']);

    const [original, paidUpgrade] = after.trn_event_purchase;
    assert.equal(after.trn_event_purchase.length, 2);
    assert.deepEqual(original, before.trn_event_purchase[0], 'The first purchase is unchanged');
    assert.equal(original.entitlements.retention_days, 14);
    assert.equal(paidUpgrade.kind, 'upgrade');
    assert.equal(paidUpgrade.amount_sen, 3000);
    assert.equal(paidUpgrade.verified_by_user_id, admin.id);
    assert.equal(paidUpgrade.entitlements.storage_gb, 60);

    const downgrade = await upgrade(admin.client, eventId, basic.id);
    assert.equal(downgrade.error?.details, 'NOTHING_TO_UPGRADE');
    assert.deepEqual(await readEvent(eventId), after);

    const record = (await historyOf(eventId)).find((row) => row.action === 'event_upgraded');
    assert.equal(record.actor_user_id, admin.id);
    assert.equal(record.details.amount_sen, 3000);
    assert.equal(record.details.before.storage_gb, 10);
    assert.equal(record.details.after.storage_gb, 60);
  });

  await t.test('an extension needs a reason and cannot reduce anything', async () => {
    const eventId = await book(couple);
    const extend = (changes) =>
      admin.client.rpc('extend_event', {
        target_event_id: eventId,
        change_reason: 'Album nearly full',
        ...changes,
      });
    assert.equal((await extend({ new_storage_gb: 20, change_reason: ' ' })).error?.code, '23514');
    assert.equal((await extend({ new_storage_gb: 5 })).error?.details, 'CANNOT_REDUCE');
    assert.equal((await extend({ new_retention_days: 13 })).error?.details, 'CANNOT_REDUCE');
    assert.equal((await extend({})).error?.details, 'NOTHING_TO_CHANGE');
    assert.equal((await extend({ new_upload_days: 14 })).error?.code, '23514');
    assert.equal((await extend({ new_storage_gb: 20, new_retention_days: 30 })).error, null);

    const event = await readEvent(eventId);
    assert.equal(event.cfg_event_storage.allocation_gb, 20);
    assert.equal(event.retention_days, 30);
    assert.equal(event.upload_days, 3);
    assert.equal(event.trn_event_purchase.length, 1, 'An extension is not a purchase');
    const last = (await historyOf(eventId)).at(-1);
    assert.equal(last.action, 'event_extended');
    assert.equal(last.reason, 'Album nearly full');
  });

  const move = (eventId, new_event_date, changes = {}) =>
    admin.client.rpc('update_event_date', {
      target_event_id: eventId,
      new_event_date,
      change_reason: 'Date changed',
      ...changes,
    });
  const deadlinesOf = ({ event_date, uploads_end_on, retention_ends_on }) => ({
    event_date,
    uploads_end_on,
    retention_ends_on,
  });
  // Days from today to the event date and to both deadlines.
  const deadlines = (event, uploads, retention) => ({
    event_date: dateFromToday(event),
    uploads_end_on: dateFromToday(uploads),
    retention_ends_on: dateFromToday(retention),
  });

  await t.test('deadlines of a draft follow the event date both ways', async () => {
    const eventId = await book(couple);
    assert.equal((await move(eventId, dateFromToday(-1))).error?.code, '22023');
    const withoutReason = await move(eventId, dateFromToday(60), { change_reason: null });
    assert.equal(withoutReason.error?.code, '23514');
    assert.equal((await move(eventId, dateFromToday(30))).error?.details, 'NOTHING_TO_CHANGE');

    assert.equal((await move(eventId, dateFromToday(60))).error, null);
    assert.deepEqual(deadlinesOf(await readEvent(eventId)), deadlines(60, 63, 74));
    assert.equal((await move(eventId, dateFromToday(10))).error, null);
    assert.deepEqual(deadlinesOf(await readEvent(eventId)), deadlines(10, 13, 24));
    assert.equal((await historyOf(eventId)).at(-1).reason, 'Date changed');
  });

  await t.test('moving a published event never shortens its deadlines by default', async () => {
    const { id } = await bookAndPublish(couple);
    assert.equal((await move(id, dateFromToday(10))).error, null);
    assert.deepEqual(deadlinesOf(await readEvent(id)), deadlines(10, 33, 44));
    const earlier = (await historyOf(id)).at(-1);
    assert.deepEqual(earlier.details, {
      before: deadlines(30, 33, 44),
      after: deadlines(10, 33, 44),
      shorter_deadlines_allowed: false,
    });

    assert.equal((await move(id, dateFromToday(50))).error, null);
    assert.deepEqual(deadlinesOf(await readEvent(id)), deadlines(50, 53, 64));
    assert.equal((await move(id, dateFromToday(45))).error, null);
    assert.deepEqual(deadlinesOf(await readEvent(id)), deadlines(45, 53, 64));

    // Extra days still count from the event date, and can only move a kept deadline later.
    const extended = await admin.client.rpc('extend_event', {
      target_event_id: id,
      change_reason: 'More time',
      new_retention_days: 60,
    });
    assert.equal(extended.error, null);
    assert.deepEqual(deadlinesOf(await readEvent(id)), deadlines(45, 53, 105));
  });

  await t.test('an Admin can allow shorter deadlines, with a recorded reason', async () => {
    const { id } = await bookAndPublish(couple);
    const allowed = { allow_shorter_deadlines: true };
    const withoutReason = await move(id, dateFromToday(10), { ...allowed, change_reason: ' ' });
    assert.equal(withoutReason.error?.code, '23514');
    assert.deepEqual(deadlinesOf(await readEvent(id)), deadlines(30, 33, 44));

    const reason = { ...allowed, change_reason: 'Agreed with the couple' };
    assert.equal((await move(id, dateFromToday(10), reason)).error, null);
    assert.deepEqual(deadlinesOf(await readEvent(id)), deadlines(10, 13, 24));
    const record = (await historyOf(id)).at(-1);
    assert.equal(record.actor_user_id, admin.id);
    assert.equal(record.reason, 'Agreed with the couple');
    assert.equal(record.details.shorter_deadlines_allowed, true);
  });

  await t.test('an Admin corrects the package on a request before confirming it', async () => {
    const [chosen, right, hidden, inactive] = await Promise.all([
      createPackage('Chosen', { status: 'active' }),
      createPackage('Right', { status: 'active' }),
      createPackage('Hidden'),
      createPackage('Retired', { status: 'inactive' }),
    ]);
    const send = (target_package_id) => {
      const { target_customer_id, ...details } = bookingFor(couple, {
        target_package_id,
        new_event_name: 'Tandang',
      });
      return couple.client.rpc('submit_booking_request', details);
    };
    for (const unavailable of [hidden, inactive]) {
      assert.equal((await send(unavailable.id)).error?.details, 'PACKAGE_UNAVAILABLE');
    }
    const { data: requestId, error } = await send(chosen.id);
    assert.equal(error, null);
    const target = { target_request_id: requestId };
    const correct = (new_package_id) =>
      admin.client.rpc('correct_request_package', { ...target, new_package_id });

    assert.equal((await correct(inactive.id)).error?.details, 'PACKAGE_UNAVAILABLE');
    assert.equal((await correct(chosen.id)).error?.details, 'NOTHING_TO_CHANGE');
    assert.equal((await correct(right.id)).error, null);
    const direct = await admin.client
      .from('trn_booking_request')
      .update({ package_id: chosen.id })
      .eq('id', requestId);
    assert.equal(direct.error?.code, '42501', 'Corrections cannot skip the history');

    const payment = await paymentFor(requestId);
    const approval = await admin.client.rpc('approve_booking_request', {
      ...target,
      reviewed_version: payment.reviewed_version,
      customer_informed: true,
    });
    assert.equal(approval.error, null);
    const booked = await admin.client.rpc('confirm_booking_payment', payment);
    assert.equal(booked.error, null);
    assert.equal((await readEvent(booked.data)).package_id, right.id);
    assert.equal((await correct(chosen.id)).error?.details, 'REQUEST_NOT_OPEN');

    const [entry] = await queryLocalDatabase(
      `select actor_user_id, details->'before'->>'package_id' as before,
         details->'after'->>'package_id' as after
       from public.aud_activity_log
       where booking_request_id = '${requestId}' and action = 'request_package_corrected'`,
    );
    assert.deepEqual(entry, { actor_user_id: admin.id, before: chosen.id, after: right.id });
  });

  await t.test('cancelling needs a reason, stops changes and keeps every record', async () => {
    const { id } = await bookAndPublish(couple);
    const before = await readEvent(id);
    const cancel = (change_reason) =>
      admin.client.rpc('cancel_event', { target_event_id: id, change_reason });
    for (const reason of [null, ' ']) {
      assert.equal((await cancel(reason)).error?.code, '23514');
    }
    assert.equal((await readEvent(id)).status, 'published', 'A failed cancellation is undone');

    const attempts = await Promise.all([1, 2, 3].map(() => cancel('Wedding called off')));
    assert.equal(attempts.filter(({ error }) => error === null).length, 1);
    assert.ok(attempts.every(({ error }) => error === null || error.details === 'EVENT_CANCELLED'));

    const after = await readEvent(id);
    assert.equal(after.status, 'cancelled');
    assert.deepEqual({ ...after, status: before.status, cancelled_at: null }, before);

    for (const attempt of [
      upgrade(admin.client, id),
      move(id, dateFromToday(60)),
      admin.client.rpc('extend_event', {
        target_event_id: id,
        change_reason: 'More',
        new_storage_gb: 99,
      }),
      couple.client.rpc('publish_event', { target_event_id: id }),
    ]) {
      assert.equal((await attempt).error?.details, 'EVENT_CANCELLED');
    }
    const edit = await couple.client
      .from('mst_event')
      .update({ heading: 'Changed' })
      .eq('id', id)
      .select('id');
    assert.deepEqual(edit.data, []);
    const own = await couple.client.from('mst_event').select('status').eq('id', id).single();
    assert.equal(own.data.status, 'cancelled', 'The couple can still see the event');

    const records = (await historyOf(id)).filter((row) => row.action === 'event_cancelled');
    assert.equal(records.length, 1);
    assert.equal(records[0].actor_user_id, admin.id);
    assert.equal(records[0].reason, 'Wedding called off');
    assert.equal(records[0].details.status_before, 'published');
  });

  await t.test('a cancelled event keeps its payment, which counts as revenue once', async () => {
    const cancelled = await book(couple, { new_event_name: 'Cancelled' });
    const [payment] = (await readEvent(cancelled)).trn_event_purchase;
    const cancel = { target_event_id: cancelled, change_reason: 'Refunded outside Vowed' };
    assert.equal((await admin.client.rpc('cancel_event', cancel)).error, null);
    assert.deepEqual((await readEvent(cancelled)).trn_event_purchase, [payment]);

    const booked = await book(couple, { new_event_name: 'New booking' });
    const revenueOf = async (client) => {
      const { data, error } = await client
        .from('revenue_purchase')
        .select('event_id, amount_sen')
        .in('event_id', [cancelled, booked])
        .order('event_id');
      return error?.code ?? data;
    };
    const both = [cancelled, booked].sort().map((event_id) => ({ event_id, amount_sen: 4900 }));
    assert.deepEqual(await revenueOf(admin.client), both);
    assert.deepEqual(await revenueOf(couple.client), []);
    assert.equal(await revenueOf(anonymous), '42501');

    // An event that was booked again under the old rule, with one payment, still counts once.
    await changeLocalDatabase([
      `update public.mst_event set replaces_event_id = '${cancelled}' where id = '${booked}'`,
    ]);
    assert.deepEqual(await revenueOf(admin.client), [{ event_id: booked, amount_sen: 4900 }]);
  });

  await t.test('a wedding is rescheduled without a new booking or payment', async () => {
    const { id, slug } = await bookAndPublish(couple);
    const { trn_event_purchase: payments } = await readEvent(id);
    assert.equal((await move(id, dateFromToday(90))).error, null);
    const moved = await readEvent(id);
    assert.equal(moved.event_date, dateFromToday(90));
    assert.deepEqual([moved.status, moved.slug], ['published', slug]);
    assert.deepEqual(moved.trn_event_purchase, payments);
  });

  await t.test('a deactivated customer cannot sign in, and their purchases remain', async () => {
    const customer = await signInAs('COUPLE', 'deactivated');
    const eventId = await book(customer);
    const ban = await trusted.auth.admin.updateUserById(customer.id, { ban_duration: '876000h' });
    assert.equal(ban.error, null);
    const { publishableKey } = await readLocalKeys();
    const browser = createClient(localUrl, publishableKey, clientOptions);
    const signIn = await browser.auth.signInWithPassword(customer.credentials);
    assert.equal(signIn.error?.code, 'user_banned');
    assert.equal((await readEvent(eventId)).trn_event_purchase.length, 1);
  });

  await t.test('records of a sold event cannot be lost by deleting an account', async () => {
    for (const id of [couple.id, admin.id]) {
      assert.notEqual((await trusted.auth.admin.deleteUser(id)).error, null);
    }
    const { data } = await admin.client.from('mst_profile').select('user_id');
    assert.equal(data.length, 1);
  });
});
