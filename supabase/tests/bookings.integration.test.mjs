import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import { queryLocalDatabase } from './local-supabase.mjs';

test('local booking requests', async (t) => {
  const {
    admin,
    couple,
    otherCouple,
    anonymous,
    trusted,
    createPackage,
    bookingFor,
    book,
    readEvent,
    signInAs,
  } = await createEventFixtures(t, 'bookings');
  const onSale = await createPackage('On sale', { status: 'active', price_sen: 7900 });

  const rpc = (name, parameters, { client } = admin) => client.rpc(name, parameters);
  const detailsOf = (changes = {}) => ({
    new_event_name: `Sanding ${randomUUID().slice(0, 8)}`,
    new_event_date: dateFromToday(40),
    new_venue_name: 'Dewan Seri',
    attendance: 300,
    ...changes,
  });
  async function record(changes = {}) {
    const { data, error } = await rpc('create_booking_request', {
      target_customer_id: couple.id,
      target_package_id: onSale.id,
      ...detailsOf(changes),
    });
    assert.equal(error, null);
    return data;
  }
  async function readRequest(id) {
    const { data, error } = await rpc('get_booking_request', { target_request_id: id });
    assert.equal(error, null);
    return data[0];
  }
  /** Confirms the payment with what the request says, as the Admin page does. */
  async function confirm(id, changes = {}) {
    const request = await readRequest(id);
    return rpc('create_booking', {
      target_request_id: id,
      target_customer_id: request.customer_id,
      target_package_id: request.package_id,
      new_event_name: request.event_name,
      new_event_date: request.event_date,
      new_venue_name: request.venue_name,
      attendance: request.expected_attendance,
      paid_amount_sen: request.quoted_price_sen,
      paid_reference: `REF-${id}`,
      paid_on: dateFromToday(0),
      ...changes,
    });
  }
  const historyOf = (id) =>
    queryLocalDatabase(
      `select action, actor_user_id, reason from public.aud_activity_log
       where booking_request_id = '${id}' order by id`,
    );
  const changePackage = (id, changes) =>
    admin.client.from('cfg_package').update(changes).eq('id', id);

  await t.test('only an Admin can manage requests', async () => {
    const target_request_id = await record();
    for (const account of [{ client: anonymous }, couple, { client: trusted }]) {
      for (const [name, parameters] of [
        [
          'create_booking_request',
          { target_customer_id: couple.id, target_package_id: onSale.id, ...detailsOf() },
        ],
        ['correct_booking_request', { target_request_id, ...detailsOf() }],
        [
          'approve_booking_request',
          { target_request_id, reviewed_package_id: onSale.id, reviewed_price_sen: 7900 },
        ],
        ['decline_booking_request', { target_request_id, change_reason: 'No' }],
        ['cancel_booking_request', { target_request_id, change_reason: 'No' }],
        ['list_booking_requests', {}],
        ['get_booking_request', { target_request_id }],
      ]) {
        assert.equal((await rpc(name, parameters, account)).error?.code, '42501', name);
      }
    }
    assert.equal((await readRequest(target_request_id)).status, 'approved');
  });

  await t.test('a request keeps its price and contents when the package changes', async () => {
    const offered = await createPackage('Offered', { status: 'active', price_sen: 4990 });
    const { data: sent, error } = await couple.client
      .from('trn_booking_request')
      .insert({
        customer_id: couple.id,
        event_name: 'Nikah',
        event_date: dateFromToday(50),
        venue_name: 'Masjid',
        expected_attendance: 100,
        package_id: offered.id,
      })
      .select('id, quoted_price_sen')
      .single();
    assert.equal(error, null);
    assert.equal(sent.quoted_price_sen, 4990);

    const edit = await changePackage(offered.id, {
      price_sen: 99900,
      upload_days: 0,
      retention_days: 1,
      features: ['invitation'],
      themes: ['rose'],
      photo_filters: ['original'],
      storage_allocation_gb: 1,
      status: 'inactive',
    });
    assert.equal(edit.error, null);
    assert.equal((await readRequest(sent.id)).quoted_price_sen, 4990);

    // The package is no longer sold, but this request is still valid.
    assert.equal((await confirm(sent.id)).error?.details, 'REQUEST_NOT_APPROVED');
    const approval = {
      target_request_id: sent.id,
      reviewed_package_id: offered.id,
      reviewed_price_sen: 4990,
    };
    assert.equal((await rpc('approve_booking_request', approval)).error, null);
    const twice = await rpc('approve_booking_request', approval);
    assert.equal(twice.error?.details, 'NOTHING_TO_CHANGE');
    const booked = await confirm(sent.id);
    assert.equal(booked.error, null);
    const event = await readEvent(booked.data);
    assert.deepEqual(
      [event.upload_days, event.retention_days, event.features, event.themes, event.photo_filters],
      [3, 14, ['invitation', 'camera'], ['ivory'], ['original', 'cinema']],
    );
    assert.equal(event.cfg_event_storage.allocation_gb, 10);
    assert.equal(event.trn_event_purchase[0].amount_sen, 4990);
    assert.equal((await readRequest(sent.id)).event_id, booked.data);
  });

  await t.test('the snapshot comes from the database, with a running promotion', async () => {
    const day = 24 * 60 * 60 * 1000;
    const promoted = await createPackage('Promoted', {
      status: 'active',
      promo_price_sen: 1900,
      promo_starts_at: new Date(Date.now() - day).toISOString(),
      promo_ends_at: new Date(Date.now() + day).toISOString(),
    });
    const id = await record({ target_package_id: promoted.id });
    assert.equal((await readRequest(id)).quoted_price_sen, 1900);

    const row = {
      customer_id: couple.id,
      event_name: 'Spoofed',
      event_date: dateFromToday(50),
      venue_name: 'Dewan',
      expected_attendance: 100,
      package_id: onSale.id,
    };
    for (const spoof of [
      { quoted_price_sen: 1 },
      { package_snapshot: {} },
      { status: 'approved' },
      { event_date: dateFromToday(-1) },
    ]) {
      const insert = await couple.client.from('trn_booking_request').insert({ ...row, ...spoof });
      assert.equal(insert.error?.code, '42501');
    }
    const internal = await couple.client.from('trn_booking_request').select('package_snapshot');
    assert.equal(internal.error?.code, '42501', 'Couples never see internal storage');
  });

  await t.test('details and package can be corrected before payment, with history', async () => {
    const id = await record();
    const corrected = detailsOf({ new_venue_name: 'Dewan Baru', attendance: 450 });
    const correct = (changes) =>
      rpc('correct_booking_request', { target_request_id: id, ...corrected, ...changes });
    assert.equal((await correct()).error, null);
    assert.equal((await correct()).error?.details, 'NOTHING_TO_CHANGE');
    assert.equal((await correct({ new_event_date: dateFromToday(-1) })).error?.code, '22023');
    assert.equal((await correct({ attendance: 0 })).error?.code, '23514');
    const request = await readRequest(id);
    assert.equal(request.venue_name, 'Dewan Baru');
    assert.equal(request.expected_attendance, 450);
    assert.equal(request.quoted_price_sen, 7900, 'The agreed price stays');

    const bigger = await createPackage('Bigger', { price_sen: 14900 });
    const swap = await rpc('correct_request_package', {
      target_request_id: id,
      new_package_id: bigger.id,
    });
    assert.equal(swap.error, null);
    assert.equal((await readRequest(id)).quoted_price_sen, 14900);

    assert.equal((await confirm(id)).error, null);
    assert.equal((await correct({ attendance: 10 })).error?.details, 'REQUEST_NOT_OPEN');
    assert.deepEqual(
      (await historyOf(id)).map((row) => row.action),
      ['request_created', 'request_corrected', 'request_package_corrected', 'event_booked'],
    );
  });

  await t.test(
    'a payment is refused when the details changed after the Admin read them',
    async () => {
      const id = await record();
      const stale = await readRequest(id);
      const corrected = detailsOf({ new_event_date: dateFromToday(47) });
      const correct = await rpc('correct_booking_request', { target_request_id: id, ...corrected });
      assert.equal(correct.error, null);
      const late = await confirm(id, { new_event_date: stale.event_date });
      assert.equal(late.error?.details, 'REQUEST_CHANGED');
      assert.equal((await readRequest(id)).status, 'approved');
      assert.equal((await confirm(id)).error, null);
    },
  );

  await t.test('declining and cancelling need a reason and stop the booking', async () => {
    for (const [name, status] of [
      ['decline_booking_request', 'declined'],
      ['cancel_booking_request', 'cancelled'],
    ]) {
      const id = await record();
      const close = (change_reason) => rpc(name, { target_request_id: id, change_reason });
      for (const reason of [null, ' ']) {
        assert.equal((await close(reason)).error?.code, '23514');
      }
      assert.equal((await readRequest(id)).status, 'approved', 'A refused change is undone');

      assert.equal((await close('Date not available')).error, null);
      const request = await readRequest(id);
      assert.equal(request.status, status);
      assert.equal(request.closing_reason, 'Date not available');
      assert.equal((await confirm(id)).error?.details, 'REQUEST_NOT_OPEN');
      const [, closed] = await historyOf(id);
      assert.deepEqual(closed, {
        action: `request_${status}`,
        actor_user_id: admin.id,
        reason: 'Date not available',
      });
    }
    const paid = await record();
    assert.equal((await confirm(paid)).error, null);
    const tooLate = { target_request_id: paid, change_reason: 'Changed mind' };
    const cancel = await rpc('cancel_booking_request', tooLate);
    assert.equal(cancel.error?.details, 'REQUEST_NOT_OPEN', 'A paid booking is not cancelled here');
  });

  await t.test('a deactivated customer gets no booking', async () => {
    const customer = await signInAs('COUPLE', 'inactive');
    const id = await record({ target_customer_id: customer.id });
    const setActive = (active) => rpc('set_customer_active', { customer_id: customer.id, active });
    assert.equal((await setActive(false)).error, null);

    const attempts = [
      confirm(id),
      rpc('create_booking', bookingFor(customer)),
      rpc('create_booking_request', {
        target_customer_id: customer.id,
        target_package_id: onSale.id,
        ...detailsOf(),
      }),
    ];
    for (const { error } of await Promise.all(attempts)) {
      assert.equal(error?.details, 'CUSTOMER_DEACTIVATED');
    }
    assert.equal((await readRequest(id)).status, 'approved');
    assert.equal((await setActive(true)).error, null);
    assert.equal((await confirm(id)).error, null);
  });

  await t.test('repeated submissions create one request, one event and one payment', async () => {
    const details = detailsOf();
    const requests = await Promise.all(
      Array.from({ length: 5 }, () =>
        rpc('create_booking_request', {
          target_customer_id: couple.id,
          target_package_id: onSale.id,
          ...details,
        }),
      ),
    );
    const created = requests.filter(({ error }) => error === null);
    assert.equal(created.length, 1);
    assert.ok(requests.every(({ error }) => error === null || error.code === '23505'));

    const confirmations = await Promise.all(
      Array.from({ length: 5 }, () => confirm(created[0].data)),
    );
    assert.equal(confirmations.filter(({ error }) => error === null).length, 1);
    assert.ok(
      confirmations.every(({ error }) => error === null || error.details === 'REQUEST_NOT_OPEN'),
    );
  });

  await t.test('one payment cannot pay for two bookings or an upgrade', async () => {
    const ids = [await record(), await record({ target_customer_id: otherCouple.id })];
    const reference = `BANK-${randomUUID()}`;
    const results = await Promise.all([
      confirm(ids[0], { paid_reference: reference }),
      confirm(ids[1], { paid_reference: ` ${reference.toLowerCase()} ` }),
    ]);
    assert.deepEqual(results.map(({ error }) => error?.details ?? 'booked').sort(), [
      'PAYMENT_ALREADY_RECORDED',
      'booked',
    ]);

    const premium = await createPackage('Premium', { storage_allocation_gb: 60 });
    const upgrade = await rpc('upgrade_event', {
      target_event_id: await book(couple),
      target_package_id: premium.id,
      paid_amount_sen: 3000,
      paid_reference: reference,
      paid_on: dateFromToday(0),
    });
    assert.equal(upgrade.error?.details, 'PAYMENT_ALREADY_RECORDED');
  });

  await t.test('a replaced booking may repeat its payment, also twice in a row', async () => {
    const booking = bookingFor(couple, { new_event_name: 'Rebooked' });
    let replaced_event_id;
    for (let round = 0; round < 3; round++) {
      const { data, error } = await rpc('create_booking', { ...booking, replaced_event_id });
      assert.equal(error, null);
      const cancel = { target_event_id: data, change_reason: 'Wrong package' };
      assert.equal((await rpc('cancel_event', cancel)).error, null);
      replaced_event_id = data;
    }
  });

  await t.test('an upgrade cannot repeat the payment of the event it replaced', async () => {
    const booking = bookingFor(couple, { new_event_name: 'Replaced' });
    const first = await rpc('create_booking', booking);
    assert.equal(first.error, null);
    const cancel = { target_event_id: first.data, change_reason: 'New date' };
    assert.equal((await rpc('cancel_event', cancel)).error, null);
    const second = await rpc('create_booking', {
      ...booking,
      paid_reference: `NEW-${randomUUID()}`,
      replaced_event_id: first.data,
    });
    assert.equal(second.error, null);
    const premium = await createPackage('Upgrade', { storage_allocation_gb: 60 });
    const upgrade = await rpc('upgrade_event', {
      target_event_id: second.data,
      target_package_id: premium.id,
      paid_amount_sen: 3000,
      paid_reference: booking.paid_reference,
      paid_on: dateFromToday(0),
    });
    assert.equal(upgrade.error?.details, 'PAYMENT_ALREADY_RECORDED');
  });

  await t.test('requests are listed by status and customer', async () => {
    const id = await record({ target_customer_id: otherCouple.id });
    const list = async (parameters) =>
      (await rpc('list_booking_requests', { page_limit: 100, ...parameters })).data;
    const own = await list({ target_customer_id: otherCouple.id, request_status: 'open' });
    assert.ok(own.some((request) => request.id === id));
    assert.ok(own.every((request) => request.customer_id === otherCouple.id));
    assert.equal(own[0].customer_name, 'Test other');
    assert.ok(!(await list({ request_status: 'booked' })).some((request) => request.id === id));
    const missing = await rpc('get_booking_request', { target_request_id: randomUUID() });
    assert.equal(missing.error?.details, 'REQUEST_NOT_FOUND');
  });
});
