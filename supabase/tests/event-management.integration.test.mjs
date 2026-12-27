import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { INVITATION, createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import { changeLocalDatabase } from './local-supabase.mjs';

test('Admin event management', async (t) => {
  const {
    admin,
    couple,
    anonymous,
    trusted,
    basic,
    createPackage,
    book,
    bookAndPublish,
    readEvent,
    signInAs,
  } = await createEventFixtures(t, 'event-management');

  const correction = (id, changes = {}) => ({
    target_event_id: id,
    new_event_name: 'Sanding Sofea',
    new_venue_name: 'Dewan Baru',
    attendance: 450,
    ...changes,
  });
  const historyFor = async (id) => {
    const { data, error } = await admin.client.rpc('list_event_history', { target_event_id: id });
    assert.equal(error, null);
    return data;
  };
  /** Reads every page, because other local events may exist. */
  const idsIn = async (stage) => {
    const ids = [];
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await admin.client.rpc('list_events', {
        event_stage: stage,
        page_limit: 100,
        page_offset: offset,
      });
      assert.equal(error, null);
      ids.push(...data.map((event) => event.id));
      if (data.length < 100) {
        return ids;
      }
    }
  };

  await t.test('only an Admin can list, open and correct events or read history', async () => {
    const id = await book(couple);
    for (const client of [anonymous, couple.client, trusted]) {
      for (const attempt of [
        client.rpc('list_events'),
        client.rpc('get_event', { target_event_id: id }),
        client.rpc('list_event_history', { target_event_id: id }),
        client.rpc('correct_event_details', correction(id)),
        client.from('vw_event').select('id'),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
    const directly = await admin.client.from('vw_event').select('id');
    assert.equal(directly.error?.code, '42501', 'The view has no grants, also for Admins');
    assert.equal((await readEvent(id)).event_name, 'Sanding');
  });

  await t.test('an event shows its customer, deadlines and storage', async () => {
    const id = await book(couple);
    const { data, error } = await admin.client.rpc('get_event', { target_event_id: id });
    assert.equal(error, null);
    assert.equal(data.length, 1);
    const { customer_id, customer_name, customer_email, stage, allocation_gb, uploads_end_on } =
      data[0];
    assert.deepEqual(
      { customer_id, customer_name, customer_email, stage, allocation_gb, uploads_end_on },
      {
        customer_id: couple.id,
        customer_name: 'Test couple',
        customer_email: couple.credentials.email,
        stage: 'draft',
        allocation_gb: 10,
        uploads_end_on: dateFromToday(33),
      },
    );
    const missing = await admin.client.rpc('get_event', { target_event_id: randomUUID() });
    assert.equal(missing.error?.details, 'EVENT_NOT_FOUND');
  });

  await t.test('the list filters by stage, and the retention deadline ends an event', async () => {
    const draft = await book(couple);
    const { id: published } = await bookAndPublish(couple);
    const { id: ended } = await bookAndPublish(couple);
    const cancelled = await book(couple);
    const cancel = { target_event_id: cancelled, change_reason: 'Stop' };
    assert.equal((await admin.client.rpc('cancel_event', cancel)).error, null);
    // The last day of the album is still included.
    const dayAfter = basic.retention_days + 1;
    await changeLocalDatabase([
      `update public.mst_event set event_date = '${dateFromToday(-dayAfter)}' where id = '${ended}'`,
      `update public.mst_event set event_date = '${dateFromToday(1 - dayAfter)}'
         where id = '${published}'`,
    ]);

    const own = [draft, published, ended, cancelled];
    for (const [stage, expected] of [
      ['draft', [draft]],
      ['published', [published]],
      ['ended', [ended]],
      ['cancelled', [cancelled]],
      ['current', [draft, published]],
      [null, own],
    ]) {
      const listed = (await idsIn(stage)).filter((id) => own.includes(id));
      assert.deepEqual(listed.sort(), [...expected].sort(), `stage ${stage}`);
    }
    const tooMany = await admin.client.rpc('list_events', { page_limit: 101 });
    assert.equal(tooMany.error?.code, '22023');

    // An Admin can still open an ended event again.
    const extend = await admin.client.rpc('extend_event', {
      target_event_id: ended,
      change_reason: 'The couple asked for more time',
      new_retention_days: basic.retention_days + 30,
    });
    assert.equal(extend.error, null);
    assert.ok((await idsIn('published')).includes(ended));
  });

  await t.test('a paid event is corrected without changing its date or purchase', async () => {
    const { id } = await bookAndPublish(couple);
    const before = await readEvent(id);
    const correct = (changes) => admin.client.rpc('correct_event_details', correction(id, changes));

    for (const [changes, code] of [
      [{ new_event_name: ' ' }, '23514'],
      [{ new_venue_name: ' ' }, '22023'],
      [{ new_venue_name: null }, '22023'],
      [{ attendance: 0 }, '23514'],
    ]) {
      assert.equal((await correct(changes)).error?.code, code, JSON.stringify(changes));
    }
    assert.deepEqual(await readEvent(id), before);

    assert.equal((await correct()).error, null);
    assert.deepEqual(await readEvent(id), {
      ...before,
      event_name: 'Sanding Sofea',
      venue_name: 'Dewan Baru',
      expected_attendance: 450,
    });
    assert.equal((await correct()).error?.details, 'NOTHING_TO_CHANGE');

    const cancel = { target_event_id: id, change_reason: 'Stop' };
    assert.equal((await admin.client.rpc('cancel_event', cancel)).error, null);
    assert.equal((await correct({ attendance: 1 })).error?.details, 'EVENT_CANCELLED');
  });

  await t.test('history says who changed what and why, for the event and its booking', async () => {
    const id = await book(couple, {
      new_event_date: dateFromToday(50),
      new_venue_name: INVITATION.venue_name,
    });
    const other = await book(couple, { new_event_name: 'Other event' });
    assert.equal((await admin.client.rpc('correct_event_details', correction(id))).error, null);
    const move = await admin.client.rpc('update_event_date', {
      target_event_id: id,
      new_event_date: dateFromToday(60),
      change_reason: 'New hall date',
    });
    assert.equal(move.error, null);

    const history = await historyFor(id);
    assert.deepEqual(
      history.map((entry) => entry.action),
      ['event_date_changed', 'event_corrected', 'event_booked', 'request_created'],
    );
    assert.ok(history.every((entry) => entry.actor_name === 'Test admin'));
    assert.equal(history[0].reason, 'New hall date');
    assert.deepEqual(history[0].changes[0], {
      field: 'event_date',
      before: dateFromToday(50),
      after: dateFromToday(60),
    });
    assert.deepEqual(
      history[1].changes.map((change) => change.field),
      ['event_name', 'expected_attendance', 'venue_name'],
    );
    assert.deepEqual(
      (await historyFor(other)).map((entry) => entry.action),
      ['event_booked', 'request_created'],
    );
  });

  await t.test('an event and its history show the printed invitations', async () => {
    const few = await createPackage('Cards 20', { printed_invitations: 20 });
    const many = await createPackage('Cards 50', { printed_invitations: 50 });
    const id = await book(couple, { target_package_id: few.id });
    const upgraded = await admin.client.rpc('upgrade_event', {
      target_event_id: id,
      target_package_id: many.id,
      paid_amount_sen: 3000,
      paid_reference: `UPGRADE-${id}`,
      paid_on: dateFromToday(0),
    });
    assert.equal(upgraded.error, null);
    const { data } = await admin.client.rpc('get_event', { target_event_id: id });
    assert.equal(data[0].printed_invitations, 50);
    assert.deepEqual((await historyFor(id))[0].changes, [
      { field: 'package_name', before: few.name, after: many.name },
      { field: 'printed_invitations', before: 20, after: 50 },
    ]);
  });

  await t.test('a deactivated customer cannot pay for an upgrade', async () => {
    const customer = await signInAs('COUPLE', 'deactivated');
    const id = await book(customer);
    const bigger = await createPackage('Bigger', { storage_allocation_gb: 60 });
    const ban = await trusted.auth.admin.updateUserById(customer.id, { ban_duration: '876000h' });
    assert.equal(ban.error, null);
    const upgrade = await admin.client.rpc('upgrade_event', {
      target_event_id: id,
      target_package_id: bigger.id,
      paid_amount_sen: 3000,
      paid_reference: `UPGRADE-${id}`,
      paid_on: dateFromToday(0),
    });
    assert.equal(upgrade.error?.details, 'CUSTOMER_DEACTIVATED');
    assert.equal((await readEvent(id)).trn_event_purchase.length, 1);
  });
});
