import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import { changeLocalDatabase, localUrl, queryLocalDatabase } from './local-supabase.mjs';

const PRICE = 7900;

test('local simulated FPX payments', async (t) => {
  const { admin, couple, otherCouple, anonymous, trusted, createPackage, readEvent } =
    await createEventFixtures(t, 'payments');
  const onSale = await createPackage('On sale', { status: 'active', price_sen: PRICE });
  const [{ allowed_server_url: serverUrl }] = await queryLocalDatabase(
    `select allowed_server_url from public.cfg_payment_provider where name = 'mock_fpx'`,
  );
  assert.ok(serverUrl, 'Run supabase/seed.sql on the local database first');

  const asAdmin = async (name, parameters) => (await admin.client.rpc(name, parameters)).error;

  /** A couple sends a booking, and an Admin approves it unless `approve` is false. */
  async function request({ approve = true, customer = couple } = {}) {
    const { data, error } = await customer.client
      .from('trn_booking_request')
      .insert({
        customer_id: customer.id,
        event_name: `Sanding ${randomUUID().slice(0, 8)}`,
        event_date: dateFromToday(40),
        venue_name: 'Dewan Seri',
        expected_attendance: 300,
        package_id: onSale.id,
      })
      .select('id')
      .single();
    assert.equal(error, null);
    if (approve) {
      const reviewed = { reviewed_package_id: onSale.id, reviewed_price_sen: PRICE };
      const approval = { target_request_id: data.id, ...reviewed };
      assert.equal(await asAdmin('approve_booking_request', approval), null);
    }
    return data.id;
  }

  async function call(body, { client } = couple) {
    const { data } = await client.auth.getSession();
    const response = await fetch(`${localUrl}/functions/v1/payment`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(data.session && { Authorization: `Bearer ${data.session.access_token}` }),
      },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  async function pay(request_id, account) {
    const { status, body } = await call({ action: 'start', request_id }, account);
    assert.equal(status, 200, JSON.stringify(body));
    return body.payment_id;
  }
  const choose = (payment_id, outcome, account) =>
    call({ action: 'simulate', payment_id, outcome }, account);
  const settle = (payment_id, changes = {}) =>
    trusted.rpc('settle_payment', {
      server_url: serverUrl,
      provider_name: 'mock_fpx',
      reference: `MOCK-FPX-${payment_id}`,
      outcome: 'succeeded',
      paid_amount_sen: PRICE,
      ...changes,
    });
  function expectFailure({ status, body }, expectedStatus, code) {
    assert.deepEqual([status, body.code], [expectedStatus, code]);
  }
  async function readBooking(id) {
    const { data, error } = await couple.client.rpc('list_own_bookings');
    assert.equal(error, null);
    return data.find((booking) => booking.id === id);
  }
  async function readPayment(id) {
    const { data } = await couple.client.from('trn_payment').select().eq('id', id).single();
    return data;
  }
  async function eventOf(requestId) {
    const { data } = await admin.client
      .from('mst_event')
      .select('id')
      .eq('booking_request_id', requestId);
    assert.ok(data.length <= 1, 'One request never becomes two events');
    return data[0] ? readEvent(data[0].id) : null;
  }

  await t.test('a successful payment creates one simulated purchase and event', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    const started = await readPayment(paymentId);
    assert.equal(started.amount_sen, PRICE);
    assert.equal(started.is_simulated, true);
    assert.equal(started.checkout_url, `/test-bank/${paymentId}`);
    assert.equal(await eventOf(requestId), null, 'Going to the bank is not a payment');

    assert.deepEqual((await choose(paymentId, 'succeeded')).body, { status: 'succeeded' });
    const event = await eventOf(requestId);
    assert.equal(event.cfg_event_storage.allocation_gb, 10);
    const [purchase, ...others] = event.trn_event_purchase;
    assert.equal(others.length, 0);
    assert.equal(purchase.amount_sen, PRICE);
    assert.equal(purchase.payment_reference, `MOCK-FPX-${paymentId}`);
    assert.equal(purchase.payment_id, paymentId);
    assert.equal(purchase.verified_by_user_id, null);
    assert.equal(purchase.is_simulated, true);

    const revenue = await admin.client.from('revenue_purchase').select('id').eq('id', purchase.id);
    assert.deepEqual(revenue.data, [], 'Simulated money is not revenue');
    const booking = await readBooking(requestId);
    assert.deepEqual([booking.status, booking.payment_status], ['booked', 'succeeded']);
    assert.equal(booking.can_pay_online, false);
  });

  await t.test('repeated and simultaneous confirmations create nothing twice', async () => {
    const requestId = await request();
    const starts = await Promise.all([1, 2, 3].map(() => pay(requestId)));
    assert.equal(new Set(starts).size, 1, 'A double click opens one payment');

    const reports = await Promise.all([1, 2, 3, 4].map(() => settle(starts[0])));
    assert.ok(reports.every(({ data }) => data === 'succeeded'));
    assert.equal((await choose(starts[0], 'failed')).body.status, 'succeeded', 'Success is final');
    assert.equal((await eventOf(requestId)).trn_event_purchase.length, 1);
    expectFailure(await call({ action: 'start', request_id: requestId }), 409, 'REQUEST_NOT_OPEN');
  });

  await t.test('failed and cancelled payments can be retried', async () => {
    const requestId = await request();
    const attempts = [];
    for (const outcome of ['failed', 'cancelled']) {
      const paymentId = await pay(requestId);
      attempts.push(paymentId);
      assert.deepEqual((await choose(paymentId, outcome)).body, { status: outcome });
      expectFailure(await choose(paymentId, 'succeeded'), 409, 'PAYMENT_CLOSED');
      const booking = await readBooking(requestId);
      assert.deepEqual([booking.status, booking.can_pay_online], ['approved', true]);
    }
    assert.equal(await eventOf(requestId), null);

    const last = await pay(requestId);
    assert.ok(!attempts.includes(last));
    assert.equal((await choose(last, 'succeeded')).body.status, 'succeeded');
    const { data } = await admin.client
      .from('trn_payment')
      .select('status')
      .eq('booking_request_id', requestId)
      .order('created_at');
    assert.deepEqual(
      data.map(({ status }) => status),
      ['failed', 'cancelled', 'succeeded'],
      'Every attempt is kept',
    );
  });

  await t.test('a pending payment blocks other changes until the bank decides', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    assert.equal((await choose(paymentId, 'pending')).body.status, 'pending');
    assert.equal((await readBooking(requestId)).can_pay_online, false);

    expectFailure(await call({ action: 'start', request_id: requestId }), 409, 'PAYMENT_PENDING');
    const target = { target_request_id: requestId };
    const cancel = await asAdmin('cancel_booking_request', { ...target, change_reason: 'Stop' });
    assert.equal(cancel?.details, 'PAYMENT_PENDING');
    const withdraw = await couple.client.rpc('withdraw_booking_request', target);
    assert.equal(withdraw.error?.details, 'PAYMENT_PENDING');
    assert.equal(await eventOf(requestId), null);

    assert.equal((await choose(paymentId, 'succeeded')).body.status, 'succeeded');
    assert.ok(await eventOf(requestId));
  });

  await t.test('another amount is never booked', async () => {
    const requestId = await request();
    const { body } = await call({ action: 'start', request_id: requestId, amount_sen: 1 });
    assert.equal(
      (await readPayment(body.payment_id)).amount_sen,
      PRICE,
      'A sent amount is ignored',
    );

    assert.equal((await settle(body.payment_id, { paid_amount_sen: 100 })).data, 'review');
    const payment = await readPayment(body.payment_id);
    assert.deepEqual([payment.status, payment.review_reason], ['review', 'AMOUNT_MISMATCH']);
    assert.equal((await settle(body.payment_id)).data, 'review', 'Only an Admin can resolve it');
    assert.equal(await eventOf(requestId), null);

    // Nobody pays twice while an Admin checks it, and the Admin list shows it.
    expectFailure(await call({ action: 'start', request_id: requestId }), 409, 'PAYMENT_IN_REVIEW');
    assert.equal((await readBooking(requestId)).can_pay_online, false);
    const review = { request_status: 'payment_review', page_limit: 100 };
    const listed = async () =>
      (await admin.client.rpc('list_booking_requests', review)).data.some(
        ({ id }) => id === requestId,
      );
    assert.equal(await listed(), true);

    const resolve = { target_payment_id: body.payment_id, change_reason: 'Checked' };
    const byCouple = await couple.client.rpc('resolve_payment', resolve);
    assert.equal(byCouple.error?.code, '42501');
    const silent = await asAdmin('resolve_payment', { ...resolve, change_reason: ' ' });
    assert.equal(silent?.code, '23514');
    assert.equal(await asAdmin('resolve_payment', resolve), null);
    assert.equal((await readPayment(body.payment_id)).status, 'resolved');
    assert.equal(await listed(), false);
    assert.equal((await choose(await pay(requestId), 'succeeded')).body.status, 'succeeded');
  });

  await t.test('an Admin can end a payment that stays pending', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    await choose(paymentId, 'pending');
    const resolve = { target_payment_id: paymentId, change_reason: 'No answer from the bank' };
    assert.equal(await asAdmin('resolve_payment', resolve), null);
    assert.equal((await asAdmin('resolve_payment', resolve))?.details, 'PAYMENT_CLOSED');
    assert.equal((await readBooking(requestId)).can_pay_online, true);
    assert.equal((await settle(paymentId)).data, 'review', 'A late success is not lost');
  });

  await t.test('nobody pays for a wedding whose uploads have ended', async () => {
    const requestId = await request();
    await changeLocalDatabase([
      `update public.trn_booking_request set event_date = '${dateFromToday(-4)}' where id = '${requestId}'`,
    ]);
    const start = await call({ action: 'start', request_id: requestId });
    expectFailure(start, 409, 'UPLOAD_PERIOD_ENDED');
    assert.equal((await readBooking(requestId)).can_pay_online, false);
  });

  await t.test('an Admin approves only the package and price they saw', async () => {
    const requestId = await request({ approve: false });
    const stale = { reviewed_package_id: onSale.id, reviewed_price_sen: PRICE + 1 };
    const error = await asAdmin('approve_booking_request', {
      target_request_id: requestId,
      ...stale,
    });
    assert.equal(error?.details, 'REQUEST_CHANGED');
  });

  await t.test('a payment that arrives after the booking was closed needs review', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    const cancel = { target_request_id: requestId, change_reason: 'Changed mind' };
    assert.equal(await asAdmin('cancel_booking_request', cancel), null);
    assert.equal((await readPayment(paymentId)).status, 'cancelled');

    assert.equal((await settle(paymentId)).data, 'review');
    assert.equal((await readPayment(paymentId)).review_reason, 'PAYMENT_CLOSED');
    assert.equal(await eventOf(requestId), null);
  });

  await t.test('a changed package replaces an open payment', async () => {
    const requestId = await request();
    const first = await pay(requestId);
    const bigger = await createPackage('Bigger', { status: 'active', price_sen: 14900 });
    const change = { target_request_id: requestId, new_package_id: bigger.id };
    assert.equal(await asAdmin('correct_request_package', change), null);

    const second = await pay(requestId);
    assert.notEqual(second, first);
    assert.equal((await readPayment(second)).amount_sen, 14900);
  });

  await t.test('only the owner of an approved booking can pay', async () => {
    const waiting = await request({ approve: false });
    const start = { action: 'start', request_id: waiting };
    expectFailure(await call(start), 409, 'REQUEST_NOT_APPROVED');

    const approved = await request();
    const startApproved = { action: 'start', request_id: approved };
    expectFailure(await call(startApproved, otherCouple), 404, 'REQUEST_NOT_FOUND');
    expectFailure(await call(startApproved, admin), 404, 'CUSTOMER_NOT_FOUND');
    expectFailure(await call(startApproved, { client: anonymous }), 401, 'UNAUTHENTICATED');
    expectFailure(await call({ action: 'start', request_id: 'x' }), 400, 'INVALID_INPUT');

    const paymentId = await pay(approved);
    for (const account of [otherCouple, admin]) {
      expectFailure(await choose(paymentId, 'succeeded', account), 404, 'PAYMENT_NOT_FOUND');
    }
    expectFailure(await choose(paymentId, 'paid'), 400, 'INVALID_INPUT');
    const { data } = await otherCouple.client.from('trn_payment').select('id').eq('id', paymentId);
    assert.deepEqual(data, []);
    assert.equal(await eventOf(approved), null);
  });

  await t.test('browsers cannot confirm or change a payment', async () => {
    const paymentId = await pay(await request());
    for (const { client } of [couple, admin, { client: anonymous }]) {
      for (const [name, parameters] of [
        [
          'start_payment',
          { server_url: serverUrl, target_customer_id: couple.id, target_request_id: randomUUID() },
        ],
        ['save_payment_checkout', { target_payment_id: paymentId, reference: 'x', url: 'x' }],
        [
          'settle_payment',
          {
            server_url: serverUrl,
            provider_name: 'mock_fpx',
            reference: `MOCK-FPX-${paymentId}`,
            outcome: 'succeeded',
            paid_amount_sen: PRICE,
          },
        ],
      ]) {
        assert.equal((await client.rpc(name, parameters)).error?.code, '42501', name);
      }
      const update = await client
        .from('trn_payment')
        .update({ status: 'succeeded' })
        .eq('id', paymentId);
      assert.equal(update.error?.code, '42501');
      const provider = await client.from('cfg_payment_provider').select();
      assert.equal(provider.error?.code, '42501');
    }
    assert.equal((await readPayment(paymentId)).status, 'started');
  });

  await t.test('manual confirmation still works and closes an open payment', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    const { data } = await admin.client.rpc('get_booking_request', {
      target_request_id: requestId,
    });
    const [row] = data;
    const booking = await admin.client.rpc('create_booking', {
      target_request_id: requestId,
      target_customer_id: row.customer_id,
      target_package_id: row.package_id,
      new_event_name: row.event_name,
      new_event_date: row.event_date,
      new_venue_name: row.venue_name,
      attendance: row.expected_attendance,
      paid_amount_sen: PRICE,
      paid_reference: `BANK-${randomUUID()}`,
      paid_on: dateFromToday(0),
    });
    assert.equal(booking.error, null);
    const [purchase] = (await eventOf(requestId)).trn_event_purchase;
    assert.deepEqual([purchase.verified_by_user_id, purchase.is_simulated], [admin.id, false]);
    const revenue = await admin.client.from('revenue_purchase').select('id').eq('id', purchase.id);
    assert.equal(revenue.data.length, 1);
    assert.equal((await settle(paymentId)).data, 'review', 'Paid twice: an Admin decides');
    assert.equal((await eventOf(requestId)).trn_event_purchase.length, 1);
  });

  await t.test('typing a simulated reference does not turn it into revenue', async () => {
    const paymentId = await pay(await request());
    const typed = await admin.client.rpc('create_booking', {
      target_customer_id: couple.id,
      target_package_id: onSale.id,
      new_event_name: 'Typed',
      new_event_date: dateFromToday(60),
      new_venue_name: 'Dewan',
      attendance: 100,
      paid_amount_sen: PRICE,
      paid_reference: `mock-fpx-${paymentId} `,
      paid_on: dateFromToday(0),
    });
    assert.equal(typed.error, null);
    const premium = await createPackage('Premium', { storage_allocation_gb: 60 });
    const upgrade = await asAdmin('upgrade_event', {
      target_event_id: typed.data,
      target_package_id: premium.id,
      paid_amount_sen: 3000,
      paid_reference: `UP-${randomUUID()}`,
      paid_on: dateFromToday(0),
    });
    assert.equal(upgrade, null);
    const { trn_event_purchase: purchases } = await readEvent(typed.data);
    assert.deepEqual(
      purchases.map((purchase) => purchase.is_simulated),
      [true, true],
    );
  });

  await t.test('rebooking a simulated purchase does not turn it into revenue', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    await choose(paymentId, 'succeeded');
    const { id: cancelledId } = await eventOf(requestId);
    const cancel = { target_event_id: cancelledId, change_reason: 'Wrong date' };
    assert.equal(await asAdmin('cancel_event', cancel), null);
    const { data, error } = await admin.client.rpc('create_booking', {
      target_customer_id: couple.id,
      target_package_id: onSale.id,
      new_event_name: 'Rebooked',
      new_event_date: dateFromToday(60),
      new_venue_name: 'Dewan',
      attendance: 100,
      paid_amount_sen: PRICE,
      paid_reference: `MOCK-FPX-${paymentId}`,
      paid_on: dateFromToday(0),
      replaced_event_id: cancelledId,
    });
    assert.equal(error, null);
    assert.equal((await readEvent(data)).trn_event_purchase[0].is_simulated, true);
  });

  // Last, because it changes a setting that the other tests need.
  await t.test('nothing works where the simulated bank is not allowed', async () => {
    const requestId = await request();
    const paymentId = await pay(requestId);
    const allow = (url) =>
      changeLocalDatabase([
        `update public.cfg_payment_provider set allowed_server_url = ${url} where name = 'mock_fpx'`,
      ]);
    try {
      // The database of an authorised project, copied to another one, and a new project.
      for (const url of [`'https://other-project.supabase.co'`, 'null']) {
        await allow(url);
        const start = await call({ action: 'start', request_id: requestId });
        expectFailure(start, 503, 'ONLINE_PAYMENT_UNAVAILABLE');
        expectFailure(await choose(paymentId, 'succeeded'), 503, 'ONLINE_PAYMENT_UNAVAILABLE');
      }
      assert.equal((await readBooking(requestId)).can_pay_online, false);
    } finally {
      await allow(`'${serverUrl}'`);
    }
    assert.equal(await eventOf(requestId), null);
  });
});
