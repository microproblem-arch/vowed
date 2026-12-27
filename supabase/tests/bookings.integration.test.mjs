import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import { changeLocalDatabase, queryLocalDatabase } from './local-supabase.mjs';

const PRICE = 7900;
const QR_PRICE = 200;
const BOOTH_PRICE = 45000;

test('local bookings, add-ons and manual payments', async (t) => {
  const fixtures = await createEventFixtures(t, 'bookings');
  const { admin, couple, otherCouple, anonymous, trusted } = fixtures;
  const { createPackage, createAddon, createAddonGroup, readEvent, signInAs } = fixtures;
  const onSale = await createPackage('On sale', { status: 'active', price_sen: PRICE });
  const printedQr = await createAddon('Printed QR', { unit_price_sen: QR_PRICE, max_quantity: 50 });
  const booth = await createAddon('Ice cream booth', { unit_price_sen: BOOTH_PRICE });
  const TOTAL = PRICE + 20 * QR_PRICE + BOOTH_PRICE;
  const bothAddons = [
    { addon_id: printedQr.id, quantity: 20 },
    { addon_id: booth.id, quantity: 1 },
  ];

  const rpc = (name, parameters, { client } = admin) => client.rpc(name, parameters);
  /** A new name each time, because one customer cannot have two open bookings that look the same. */
  const detailsOf = (changes = {}) => ({
    target_package_id: onSale.id,
    new_event_name: `Sanding ${randomUUID().slice(0, 8)}`,
    new_event_date: dateFromToday(40),
    new_venue_name: 'Dewan Seri',
    attendance: 300,
    new_contact_phone: '60123456789',
    chosen_addons: [],
    reviewed_total_sen: PRICE,
    ...changes,
  });
  const withAddons = { chosen_addons: bothAddons, reviewed_total_sen: TOTAL };

  async function submit(changes, customer = couple) {
    const { data, error } = await rpc('submit_booking_request', detailsOf(changes), customer);
    assert.equal(error, null);
    return data;
  }
  async function record({ customer = couple, ...changes } = {}) {
    const booking = { target_customer_id: customer.id, ...detailsOf(changes) };
    const { data, error } = await rpc('create_booking_request', booking);
    assert.equal(error, null);
    return data;
  }
  async function readRequest(id) {
    const { data, error } = await rpc('get_booking_request', { target_request_id: id });
    assert.equal(error, null);
    return data[0];
  }
  /** Approves what the booking says now, as the Admin page does. */
  async function approve(id, changes = {}) {
    const { version } = await readRequest(id);
    return rpc('approve_booking_request', {
      target_request_id: id,
      reviewed_version: version,
      ...changes,
    });
  }
  async function confirm(id, changes = {}, account) {
    const { total_sen, version } = await readRequest(id);
    const payment = {
      target_request_id: id,
      reviewed_version: version,
      paid_amount_sen: total_sen,
      paid_reference: `REF-${id}`,
      paid_on: dateFromToday(0),
      ...changes,
    };
    return rpc('confirm_booking_payment', payment, account);
  }
  async function book(changes) {
    const id = await record(changes);
    const { data, error } = await confirm(id);
    assert.equal(error, null);
    return { requestId: id, eventId: data };
  }
  const eventsOf = async (requestId) =>
    (await admin.client.from('mst_event').select('id').eq('booking_request_id', requestId)).data;
  const historyOf = (id) =>
    queryLocalDatabase(
      `select action, actor_user_id, reason from public.aud_activity_log
       where booking_request_id = '${id}' order by id`,
    );
  const changeAddon = async (id, changes) => {
    const { error } = await admin.client.from('cfg_addon').update(changes).eq('id', id);
    assert.equal(error, null);
  };
  const detailsCode = ({ error }) => error?.details;

  await t.test('only an Admin can manage bookings and confirm payments', async () => {
    const target_request_id = await record();
    const { eventId } = await book();
    const [purchase] = (await readEvent(eventId)).trn_event_purchase;
    for (const account of [{ client: anonymous }, couple, { client: trusted }]) {
      for (const [name, parameters] of [
        ['create_booking_request', { target_customer_id: couple.id, ...detailsOf() }],
        [
          'correct_booking_request',
          {
            target_request_id,
            new_event_name: 'X',
            new_event_date: dateFromToday(40),
            new_venue_name: 'X',
            attendance: 1,
            new_contact_phone: '60123456789',
          },
        ],
        ['correct_booking_addons', { target_request_id, chosen_addons: [] }],
        ['approve_booking_request', { target_request_id, reviewed_version: 'X' }],
        [
          'confirm_booking_payment',
          {
            target_request_id,
            reviewed_version: 'X',
            paid_amount_sen: PRICE,
            paid_reference: 'X',
            paid_on: dateFromToday(0),
          },
        ],
        [
          'correct_payment',
          {
            target_purchase_id: purchase.id,
            new_reference: 'X',
            new_paid_on: dateFromToday(0),
            change_reason: 'X',
          },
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
    assert.deepEqual(await eventsOf(target_request_id), []);
  });

  await t.test('nobody can call the inner steps or write to the tables', async () => {
    const id = await submit();
    for (const account of [{ client: anonymous }, couple, admin, { client: trusted }]) {
      for (const [name, parameters] of [
        ['set_booking_addons', { target_request_id: id, chosen_addons: [] }],
        ['booking_total_sen', { target_request_id: id }],
        ['booking_addons', { target_request_id: id }],
        [
          'record_booking_request',
          { target_customer_id: couple.id, ...detailsOf(), new_status: 'approved' },
        ],
      ]) {
        assert.equal((await rpc(name, parameters, account)).error?.code, '42501', name);
      }
      for (const attempt of [
        account.client.from('trn_booking_addon').select('*'),
        account.client.from('trn_booking_addon').update({ unit_price_sen: 1 }).eq('quantity', 1),
        account.client.from('trn_booking_request').insert({
          customer_id: couple.id,
          package_id: onSale.id,
          event_name: 'Direct',
          event_date: dateFromToday(40),
          venue_name: 'Dewan',
          expected_attendance: 1,
        }),
        account.client.from('trn_booking_request').update({ status: 'booked' }).eq('id', id),
        account.client.from('trn_event_purchase').update({ amount_sen: 1 }).gte('amount_sen', 0),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
    const internal = await couple.client.from('trn_booking_request').select('package_snapshot');
    assert.equal(internal.error?.code, '42501', 'Couples never see internal storage');
  });

  await t.test('a couple sends a booking with add-ons, and an Admin sees all of it', async () => {
    const id = await submit(withAddons);
    const request = await readRequest(id);
    assert.equal(request.status, 'submitted');
    assert.equal(request.customer_id, couple.id);
    assert.equal(request.contact_phone, '60123456789');
    assert.equal(request.quoted_price_sen, PRICE);
    assert.equal(request.total_sen, TOTAL);
    assert.deepEqual(
      request.addons.map(({ name, unit_price_sen, quantity, total_sen }) => [
        name,
        unit_price_sen,
        quantity,
        total_sen,
      ]),
      [
        [booth.name, BOOTH_PRICE, 1, BOOTH_PRICE],
        [printedQr.name, QR_PRICE, 20, 20 * QR_PRICE],
      ],
    );

    const own = await rpc('list_own_bookings', {}, couple);
    const listed = own.data.find((booking) => booking.id === id);
    assert.deepEqual([listed.total_sen, listed.addons], [TOTAL, request.addons]);
    const others = await rpc('list_own_bookings', {}, otherCouple);
    assert.ok(others.data.every((booking) => booking.id !== id));
  });

  await t.test('only an active couple can send a booking, for a package on sale', async () => {
    const { client } = await signInAs('COUPLE', 'sender');
    for (const account of [{ client: anonymous }, { client: trusted }]) {
      assert.equal(
        (await rpc('submit_booking_request', detailsOf(), account)).error?.code,
        '42501',
      );
    }
    const byAdmin = await rpc('submit_booking_request', detailsOf());
    assert.equal(detailsCode(byAdmin), 'CUSTOMER_NOT_FOUND');

    const send = (changes) => rpc('submit_booking_request', detailsOf(changes), { client });
    const hidden = await createPackage('Hidden', { price_sen: PRICE });
    for (const target_package_id of [hidden.id, null, randomUUID()]) {
      assert.equal(detailsCode(await send({ target_package_id })), 'PACKAGE_UNAVAILABLE');
    }
    for (const [changes, code] of [
      [{ new_event_date: dateFromToday(-1) }, '22023'],
      [{ new_event_date: null }, '22023'],
      [{ new_contact_phone: null }, '22023'],
      [{ new_contact_phone: '0123456789' }, '23514'],
      [{ new_contact_phone: '+60123456789' }, '23514'],
      [{ new_event_name: ' ' }, '23514'],
      [{ attendance: 0 }, '23514'],
      [{ chosen_addons: null }, '22023'],
      [{ chosen_addons: {} }, '22023'],
    ]) {
      assert.equal((await send(changes)).error?.code, code, JSON.stringify(changes));
    }
    assert.deepEqual((await rpc('list_own_bookings', {}, { client })).data, []);
  });

  await t.test('add-ons are checked, and a refused booking saves nothing', async () => {
    const retired = await createAddon('Retired', { status: 'inactive' });
    const customer = await signInAs('COUPLE', 'addons');
    const send = (chosen_addons) =>
      rpc(
        'submit_booking_request',
        detailsOf({ chosen_addons, reviewed_total_sen: PRICE + QR_PRICE }),
        customer,
      );
    const line = (addon_id, quantity) => ({ addon_id, quantity });
    for (const [chosen, code] of [
      [[line(retired.id, 1)], 'ADDON_UNAVAILABLE'],
      [[line(randomUUID(), 1)], 'ADDON_UNAVAILABLE'],
      [[line(printedQr.id, 51)], 'ADDON_QUANTITY_EXCEEDED'],
      [[line(booth.id, 2)], 'ADDON_QUANTITY_EXCEEDED'],
    ]) {
      assert.equal(detailsCode(await send(chosen)), code);
    }
    for (const chosen of [
      [line(printedQr.id, 0)],
      [line(printedQr.id, -5)],
      [{ addon_id: printedQr.id }],
      [line(printedQr.id, 1), line(printedQr.id, 1)],
    ]) {
      assert.equal((await send(chosen)).error?.code, '22023', JSON.stringify(chosen));
    }
    assert.deepEqual((await rpc('list_own_bookings', {}, customer)).data, []);

    // A price that the customer sends is ignored.
    const spoofed = await send([{ ...line(printedQr.id, 1), unit_price_sen: 1, total_sen: 1 }]);
    assert.equal(spoofed.error, null);
    assert.equal((await readRequest(spoofed.data)).total_sen, PRICE + QR_PRICE);
  });

  await t.test('a price that changed meanwhile is never agreed unseen', async () => {
    const changing = await createAddon('Changing', { unit_price_sen: 1000 });
    const booking = detailsOf({
      chosen_addons: [{ addon_id: changing.id, quantity: 1 }],
      reviewed_total_sen: PRICE + 1000,
    });
    await changeAddon(changing.id, { unit_price_sen: 1500 });
    const stale = await rpc('submit_booking_request', booking, couple);
    assert.equal(detailsCode(stale), 'PRICE_CHANGED');
    const reviewed = { ...booking, reviewed_total_sen: PRICE + 1500 };
    assert.equal((await rpc('submit_booking_request', reviewed, couple)).error, null);
  });

  await t.test('a booking keeps its package, prices and add-ons until it is an event', async () => {
    const offered = await createPackage('Offered', { status: 'active', price_sen: 4990 });
    const extra = await createAddon('Welcome board', { unit_price_sen: 12000 });
    const total = 4990 + 12000;
    const id = await submit({
      target_package_id: offered.id,
      chosen_addons: [{ addon_id: extra.id, quantity: 1 }],
      reviewed_total_sen: total,
    });

    const edit = await admin.client
      .from('cfg_package')
      .update({
        price_sen: 99900,
        upload_days: 0,
        retention_days: 1,
        features: ['invitation', 'qr', 'download'],
        themes: ['rose'],
        photo_filters: ['original'],
        storage_allocation_gb: 1,
        status: 'inactive',
      })
      .eq('id', offered.id);
    assert.equal(edit.error, null);
    await changeAddon(extra.id, { name: `X ${extra.name}`, unit_price_sen: 1, status: 'inactive' });

    const request = await readRequest(id);
    assert.equal(request.total_sen, total);
    assert.equal(request.addons[0].name, extra.name);
    assert.equal(detailsCode(await confirm(id)), 'REQUEST_NOT_APPROVED');
    assert.equal((await approve(id)).error, null);
    assert.equal(detailsCode(await approve(id)), 'NOTHING_TO_CHANGE');
    const booked = await confirm(id);
    assert.equal(booked.error, null);

    const event = await readEvent(booked.data);
    assert.deepEqual(
      [event.upload_days, event.retention_days, event.features, event.themes, event.photo_filters],
      [3, 14, ['invitation', 'camera', 'qr', 'download'], ['ivory'], ['original', 'cinema']],
    );
    assert.equal(event.cfg_event_storage.allocation_gb, 10);
    const [purchase, ...others] = event.trn_event_purchase;
    assert.equal(others.length, 0);
    assert.equal(purchase.amount_sen, total);
    assert.equal(purchase.verified_by_user_id, admin.id);
    assert.equal(purchase.is_simulated, false);
    const paid = await readRequest(id);
    assert.deepEqual([paid.status, paid.event_id, paid.total_sen], ['booked', booked.data, total]);
  });

  await t.test('a running promotion sets the agreed price', async () => {
    const day = 24 * 60 * 60 * 1000;
    const promoted = await createPackage('Promoted', {
      status: 'active',
      promo_price_sen: 1900,
      promo_starts_at: new Date(Date.now() - day).toISOString(),
      promo_ends_at: new Date(Date.now() + day).toISOString(),
    });
    const id = await submit({ target_package_id: promoted.id, reviewed_total_sen: 1900 });
    assert.equal((await readRequest(id)).total_sen, 1900);
  });

  await t.test('the payment must equal the whole total', async () => {
    const id = await record(withAddons);
    for (const paid_amount_sen of [PRICE, TOTAL - 1, TOTAL + 1, 0, null]) {
      const { error } = await confirm(id, { paid_amount_sen });
      assert.equal(error?.details, 'AMOUNT_MISMATCH', String(paid_amount_sen));
    }
    // Someone else changed the total after this Admin opened the page.
    const fewer = { target_request_id: id, chosen_addons: [bothAddons[0]] };
    assert.equal((await rpc('correct_booking_addons', fewer)).error, null);
    assert.equal((await approve(id, { customer_informed: true })).error, null);
    const stale = await confirm(id, { paid_amount_sen: TOTAL });
    assert.equal(detailsCode(stale), 'AMOUNT_MISMATCH');
    assert.deepEqual(await eventsOf(id), []);
    assert.equal((await readRequest(id)).status, 'approved');
    assert.equal((await confirm(id)).error, null);
  });

  await t.test('an Admin corrects add-ons before payment, and agreed prices stay', async () => {
    const board = await createAddon('Board', { unit_price_sen: 5000, max_quantity: 5 });
    const id = await submit({
      chosen_addons: [{ addon_id: board.id, quantity: 2 }],
      reviewed_total_sen: PRICE + 10000,
    });
    const correct = (...chosen_addons) =>
      rpc('correct_booking_addons', { target_request_id: id, chosen_addons });
    const line = (quantity) => ({ addon_id: board.id, quantity });
    assert.equal(detailsCode(await correct(line(2))), 'NOTHING_TO_CHANGE');

    await changeAddon(board.id, { unit_price_sen: 9000, max_quantity: 3, status: 'inactive' });
    assert.equal((await correct(line(3))).error, null);
    assert.equal((await readRequest(id)).total_sen, PRICE + 15000, 'The agreed price stays');
    assert.equal(detailsCode(await correct(line(4))), 'ADDON_QUANTITY_EXCEEDED');
    await changeAddon(board.id, { max_quantity: 1 });
    assert.equal((await correct(line(2))).error, null, 'Less than what was agreed stays possible');

    assert.equal((await correct({ addon_id: booth.id, quantity: 1 })).error, null);
    assert.equal((await readRequest(id)).total_sen, PRICE + BOOTH_PRICE);
    assert.equal(detailsCode(await correct(line(1))), 'ADDON_UNAVAILABLE', 'It was removed');

    assert.equal((await approve(id, { customer_informed: true })).error, null);
    const { data: eventId, error } = await confirm(id);
    assert.equal(error, null);
    assert.equal(detailsCode(await correct()), 'REQUEST_NOT_OPEN');

    const history = await rpc('list_event_history', { target_event_id: eventId });
    const corrections = history.data.filter(({ action }) => action === 'request_addons_corrected');
    assert.deepEqual(corrections.at(-1).changes, [
      { field: 'addons', before: `${board.name} × 2`, after: `${board.name} × 3` },
      { field: 'total_sen', before: PRICE + 10000, after: PRICE + 15000 },
    ]);
    const sent = history.data.find(({ action }) => action === 'request_created');
    assert.equal(sent.actor_name, 'Test couple');
  });

  await t.test('an Admin never approves or confirms a correction they have not seen', async () => {
    const id = await submit();
    const { version: reviewed_version } = await readRequest(id);
    const corrected = await rpc('correct_booking_request', {
      target_request_id: id,
      new_event_name: 'Sanding',
      new_event_date: dateFromToday(45),
      new_venue_name: 'Dewan Seri',
      attendance: 300,
      new_contact_phone: '60123456789',
    });
    assert.equal(corrected.error, null);
    // The total is still the same, so only the version shows the change.
    assert.equal(detailsCode(await approve(id, { reviewed_version })), 'REQUEST_CHANGED');
    assert.equal(detailsCode(await approve(id, { reviewed_version: null })), 'REQUEST_CHANGED');
    assert.equal((await approve(id)).error, null);

    assert.equal(detailsCode(await confirm(id, { reviewed_version })), 'REQUEST_CHANGED');
    assert.deepEqual(await eventsOf(id), []);
    assert.equal((await confirm(id)).error, null);
  });

  await t.test('details, phone and package can be corrected before payment', async () => {
    const id = await record();
    const corrected = {
      target_request_id: id,
      new_event_name: `Corrected ${id.slice(0, 8)}`,
      new_event_date: dateFromToday(40),
      new_venue_name: 'Dewan Baru',
      attendance: 450,
      new_contact_phone: '60198765432',
    };
    const correct = (changes) => rpc('correct_booking_request', { ...corrected, ...changes });
    assert.equal((await correct()).error, null);
    assert.equal(detailsCode(await correct()), 'NOTHING_TO_CHANGE');
    assert.equal((await correct({ new_event_date: dateFromToday(-1) })).error?.code, '22023');
    assert.equal((await correct({ new_contact_phone: null })).error?.code, '22023');
    assert.equal((await correct({ attendance: 0 })).error?.code, '23514');
    const request = await readRequest(id);
    assert.deepEqual(
      [request.venue_name, request.expected_attendance, request.contact_phone, request.total_sen],
      ['Dewan Baru', 450, '60198765432', PRICE],
    );

    const bigger = await createPackage('Bigger', { price_sen: 14900 });
    const swap = { target_request_id: id, new_package_id: bigger.id };
    assert.equal((await rpc('correct_request_package', swap)).error, null);
    assert.equal((await readRequest(id)).total_sen, 14900);

    assert.equal((await approve(id, { customer_informed: true })).error, null);
    assert.equal((await confirm(id)).error, null);
    assert.equal(detailsCode(await correct({ attendance: 10 })), 'REQUEST_NOT_OPEN');
    assert.deepEqual(
      (await historyOf(id)).map((row) => row.action),
      [
        'request_created',
        'request_corrected',
        'request_package_corrected',
        'request_reapproved',
        'event_booked',
      ],
    );
  });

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
      assert.equal(detailsCode(await confirm(id)), 'REQUEST_NOT_OPEN');
      const [, closed] = await historyOf(id);
      assert.deepEqual(closed, {
        action: `request_${status}`,
        actor_user_id: admin.id,
        reason: 'Date not available',
      });
    }
    const { requestId } = await book();
    const tooLate = { target_request_id: requestId, change_reason: 'Changed mind' };
    const cancel = await rpc('cancel_booking_request', tooLate);
    assert.equal(detailsCode(cancel), 'REQUEST_NOT_OPEN', 'A paid booking is not cancelled here');
  });

  await t.test('a deactivated customer gets no booking', async () => {
    const customer = await signInAs('COUPLE', 'inactive');
    const id = await record({ customer });
    const setActive = (active) => rpc('set_customer_active', { customer_id: customer.id, active });
    assert.equal((await setActive(false)).error, null);

    const attempts = [
      confirm(id),
      rpc('create_booking_request', { target_customer_id: customer.id, ...detailsOf() }),
      // The token from before the deactivation is still unexpired.
      rpc('submit_booking_request', detailsOf(), customer),
    ];
    for (const attempt of await Promise.all(attempts)) {
      assert.equal(detailsCode(attempt), 'CUSTOMER_DEACTIVATED');
    }
    assert.equal((await readRequest(id)).status, 'approved');
    assert.equal((await setActive(true)).error, null);
    assert.equal((await confirm(id)).error, null);
  });

  await t.test('repeated submissions create one request, one event and one payment', async () => {
    const booking = detailsOf(withAddons);
    const requests = await Promise.all(
      Array.from({ length: 5 }, () => rpc('submit_booking_request', booking, couple)),
    );
    const created = requests.filter(({ error }) => error === null);
    assert.equal(created.length, 1);
    assert.ok(requests.every(({ error }) => error === null || error.code === '23505'));

    const [{ data: id }] = created;
    assert.equal((await approve(id)).error, null);
    // Two Admins may also type different references for the same payment.
    const confirmations = await Promise.all(
      Array.from({ length: 6 }, (_, index) => confirm(id, { paid_reference: `${id}-${index}` })),
    );
    assert.equal(confirmations.filter(({ error }) => error === null).length, 1);
    assert.ok(
      confirmations.every(({ error }) => error === null || error.details === 'REQUEST_NOT_OPEN'),
    );
    const events = await eventsOf(id);
    assert.equal(events.length, 1);
    assert.equal((await readEvent(events[0].id)).trn_event_purchase.length, 1);
  });

  await t.test('one payment cannot pay for two bookings or an upgrade', async () => {
    const ids = [await record(), await record({ customer: otherCouple })];
    const reference = `BANK-${randomUUID()}`;
    const results = await Promise.all([
      confirm(ids[0], { paid_reference: reference }),
      confirm(ids[1], { paid_reference: ` ${reference.toLowerCase()} ` }),
    ]);
    assert.deepEqual(results.map((result) => detailsCode(result) ?? 'booked').sort(), [
      'PAYMENT_ALREADY_RECORDED',
      'booked',
    ]);

    const premium = await createPackage('Premium', { storage_allocation_gb: 60 });
    const upgrade = await rpc('upgrade_event', {
      target_event_id: (await book()).eventId,
      target_package_id: premium.id,
      paid_amount_sen: 3000,
      paid_reference: reference,
      paid_on: dateFromToday(0),
    });
    assert.equal(detailsCode(upgrade), 'PAYMENT_ALREADY_RECORDED');
  });

  await t.test('the payment of a cancelled event cannot be used again', async () => {
    const paid_reference = `REF-${randomUUID()}`;
    const cancelled = await confirm(await record(), { paid_reference });
    assert.equal(cancelled.error, null);
    const before = await readEvent(cancelled.data);
    const cancel = { target_event_id: cancelled.data, change_reason: 'Wedding called off' };
    assert.equal((await rpc('cancel_event', cancel)).error, null);

    // The same total and a higher one, for this customer and another.
    const dearer = await createPackage('Dearer', { price_sen: 9900 });
    const higher = { target_package_id: dearer.id, reviewed_total_sen: 9900 };
    const [same, other, foreign] = [
      await record(),
      await record(higher),
      await record({ customer: otherCouple }),
    ];
    const reused = [
      confirm(same, { paid_reference }),
      confirm(same, { paid_reference: ` ${paid_reference.toLowerCase()} ` }),
      confirm(other, { paid_reference, paid_amount_sen: 9900 }),
      confirm(foreign, { paid_reference }),
    ];
    for (const attempt of await Promise.all(reused)) {
      assert.equal(detailsCode(attempt), 'PAYMENT_ALREADY_RECORDED');
    }
    const oldCall = await confirm(same, { paid_reference, replaced_event_id: cancelled.data });
    assert.equal(oldCall.error?.code, 'PGRST202', 'The old exception is gone');
    for (const id of [same, other, foreign]) {
      assert.equal((await readRequest(id)).status, 'approved', 'A refused payment changes nothing');
      assert.deepEqual(await eventsOf(id), []);
    }

    // A new payment in full works, and cannot be renamed to the old one afterwards.
    assert.equal(detailsCode(await confirm(other, { paid_amount_sen: 4900 })), 'AMOUNT_MISMATCH');
    const booked = await confirm(other, { paid_amount_sen: 9900 });
    assert.equal(booked.error, null);
    const [payment] = (await readEvent(booked.data)).trn_event_purchase;
    const renamed = await rpc('correct_payment', {
      target_purchase_id: payment.id,
      new_reference: paid_reference,
      new_paid_on: payment.purchased_on,
      change_reason: 'Typing mistake',
    });
    assert.equal(detailsCode(renamed), 'PAYMENT_ALREADY_RECORDED');
    const premium = await createPackage('Upgrade', { storage_allocation_gb: 60 });
    const upgrade = await rpc('upgrade_event', {
      target_event_id: booked.data,
      target_package_id: premium.id,
      paid_amount_sen: 3000,
      paid_reference,
      paid_on: dateFromToday(0),
    });
    assert.equal(detailsCode(upgrade), 'PAYMENT_ALREADY_RECORDED');
    const after = await readEvent(cancelled.data);
    assert.deepEqual(after.trn_event_purchase, before.trn_event_purchase);
  });

  await t.test('a mistyped reference or date is corrected, with a reason and history', async () => {
    const [{ eventId }, other] = [await book(), await book()];
    const readPurchase = async (id) => (await readEvent(id)).trn_event_purchase[0];
    const before = await readPurchase(eventId);
    const correct = (changes) =>
      rpc('correct_payment', {
        target_purchase_id: before.id,
        new_reference: ` Right-${eventId} `,
        new_paid_on: dateFromToday(-1),
        change_reason: 'Typing mistake',
        ...changes,
      });

    assert.equal((await correct({ change_reason: ' ' })).error?.code, '23514');
    const { payment_reference: taken } = await readPurchase(other.eventId);
    const repeated = await correct({ new_reference: taken.toUpperCase() });
    assert.equal(detailsCode(repeated), 'PAYMENT_ALREADY_RECORDED');
    const missing = await correct({ target_purchase_id: randomUUID() });
    assert.equal(detailsCode(missing), 'PAYMENT_NOT_FOUND');
    assert.deepEqual(await readPurchase(eventId), before, 'A refused correction changes nothing');

    assert.equal((await correct()).error, null);
    assert.equal(detailsCode(await correct()), 'NOTHING_TO_CHANGE');
    assert.deepEqual(await readPurchase(eventId), {
      ...before,
      payment_reference: `Right-${eventId}`,
      purchased_on: dateFromToday(-1),
    });
    const history = await rpc('list_event_history', { target_event_id: eventId });
    const [entry] = history.data;
    assert.deepEqual(
      [entry.action, entry.actor_name, entry.reason],
      ['payment_corrected', 'Test admin', 'Typing mistake'],
    );
    assert.deepEqual(
      entry.changes.map(({ field, before: old }) => [field, old]),
      [
        ['payment_reference', before.payment_reference],
        ['purchased_on', before.purchased_on],
      ],
    );
  });

  await t.test('requests are listed by status and customer', async () => {
    const id = await record({ customer: otherCouple });
    const list = async (parameters) =>
      (await rpc('list_booking_requests', { page_limit: 100, ...parameters })).data;
    const own = await list({ target_customer_id: otherCouple.id, request_status: 'open' });
    assert.ok(own.some((request) => request.id === id));
    assert.ok(own.every((request) => request.customer_id === otherCouple.id));
    assert.equal(own[0].customer_name, 'Test other');
    assert.ok(!(await list({ request_status: 'booked' })).some((request) => request.id === id));
    const missing = await rpc('get_booking_request', { target_request_id: randomUUID() });
    assert.equal(detailsCode(missing), 'REQUEST_NOT_FOUND');
  });

  await t.test('only Admins manage add-ons, and visitors see those on sale', async () => {
    const isListed = async (id) => {
      const { data, error } = await anonymous.rpc('list_public_addons');
      assert.equal(error, null);
      return data.some((addon) => addon.id === id);
    };
    const { data: added, error } = await admin.client
      .from('cfg_addon')
      .insert({ name: `New ${printedQr.name}`, unit_price_sen: 100 })
      .select()
      .single();
    assert.equal(error, null);
    assert.deepEqual([added.status, added.max_quantity], ['inactive', 1]);
    assert.equal(await isListed(added.id), false);
    await changeAddon(added.id, { status: 'active' });
    assert.equal(await isListed(added.id), true);

    for (const changes of [
      { unit_price_sen: -1 },
      { max_quantity: 0 },
      { name: ' ' },
      { status: 'hidden' },
    ]) {
      const update = await admin.client.from('cfg_addon').update(changes).eq('id', added.id);
      assert.equal(update.error?.code, '23514', JSON.stringify(changes));
    }
    const duplicate = await admin.client
      .from('cfg_addon')
      .insert({ name: printedQr.name, unit_price_sen: 1 });
    assert.equal(duplicate.error?.code, '23505');
    const deletion = await admin.client.from('cfg_addon').delete().eq('id', added.id);
    assert.equal(deletion.error?.code, '42501');

    assert.deepEqual((await couple.client.from('cfg_addon').select('id')).data, []);
    const update = await couple.client
      .from('cfg_addon')
      .update({ unit_price_sen: 1 })
      .eq('id', added.id)
      .select();
    assert.deepEqual(update.data, []);
    const insert = await couple.client.from('cfg_addon').insert({ name: 'X', unit_price_sen: 1 });
    assert.equal(insert.error?.code, '42501');
    assert.equal((await anonymous.from('cfg_addon').select('id')).error?.code, '42501');

    const history = await queryLocalDatabase(
      `select action, actor_user_id from public.aud_activity_log
       where addon_id = '${added.id}' order by id`,
    );
    assert.deepEqual(history, [
      { action: 'addon_created', actor_user_id: admin.id },
      { action: 'addon_updated', actor_user_id: admin.id },
    ]);
  });

  /** A service with priced options, in the order given. */
  async function createService(label, ...prices) {
    const group = await createAddonGroup(label);
    const options = [];
    for (const [index, unit_price_sen] of prices.entries()) {
      const option = { group_id: group.id, display_order: index + 1, unit_price_sen };
      options.push(await createAddon(`${label} option ${index + 1}`, option));
    }
    return { group, options };
  }
  const one = ({ id }) => ({ addon_id: id, quantity: 1 });
  const correctAddons = (id, ...chosen_addons) =>
    rpc('correct_booking_addons', { target_request_id: id, chosen_addons });

  await t.test('a customer picks one option of a service', async () => {
    const { group, options } = await createService('Booth', 30000, 45000);
    const both = detailsOf({
      chosen_addons: options.map(one),
      reviewed_total_sen: PRICE + 75000,
    });
    const refused = await rpc('submit_booking_request', both, couple);
    assert.equal(detailsCode(refused), 'ADDON_OPTION_CONFLICT');
    const own = await rpc('list_own_bookings', {}, couple);
    assert.ok(!own.data.some(({ event_name }) => event_name === both.new_event_name));
    // An Admin cannot do it either.
    const recorded = { target_customer_id: couple.id, ...both };
    const byAdmin = await rpc('create_booking_request', recorded);
    assert.equal(detailsCode(byAdmin), 'ADDON_OPTION_CONFLICT');

    const id = await submit({
      chosen_addons: [one(options[0])],
      reviewed_total_sen: PRICE + 30000,
    });
    const [line] = (await readRequest(id)).addons;
    assert.equal(line.name, `${group.name}: ${options[0].name}`);
    assert.deepEqual([line.group_id, line.total_sen], [group.id, 30000]);
    assert.equal(
      detailsCode(await correctAddons(id, ...options.map(one))),
      'ADDON_OPTION_CONFLICT',
    );
    assert.equal((await readRequest(id)).addons.length, 1);

    // Also the owner of the database cannot store two options, or two of one option.
    await assert.rejects(
      changeLocalDatabase([
        `insert into public.trn_booking_addon
           (booking_request_id, addon_id, group_id, addon_name, unit_price_sen, quantity)
         values ('${id}', '${options[1].id}', '${group.id}', 'Second', 1, 1)`,
      ]),
      /trn_booking_addon_group_key/,
    );
    await assert.rejects(
      changeLocalDatabase([
        `update public.trn_booking_addon set quantity = 2 where booking_request_id = '${id}'`,
      ]),
      /trn_booking_addon_option_is_single/,
    );
  });

  await t.test('an Admin can swap one option for another', async () => {
    const { options } = await createService('Swap', 30000, 45000);
    const id = await submit({
      chosen_addons: [one(options[0])],
      reviewed_total_sen: PRICE + 30000,
    });
    assert.equal((await correctAddons(id, one(options[1]))).error, null);
    const request = await readRequest(id);
    assert.deepEqual(
      request.addons.map(({ addon_id }) => addon_id),
      [options[1].id],
    );
    assert.equal(request.total_sen, PRICE + 45000);
  });

  await t.test('later changes to a service never reach a booking', async () => {
    const [first, second] = [await createAddon('Loose A'), await createAddon('Loose B')];
    const id = await submit({
      chosen_addons: [one(first), one(second)],
      reviewed_total_sen: PRICE + 400,
    });
    const agreed = (await readRequest(id)).addons;
    const group = await createAddonGroup('Later');
    await changeAddon(first.id, { group_id: group.id, unit_price_sen: 999 });
    await changeAddon(second.id, { group_id: group.id, status: 'inactive' });
    assert.deepEqual((await readRequest(id)).addons, agreed);

    const added = [one(first), one(second), { addon_id: printedQr.id, quantity: 3 }];
    assert.equal((await correctAddons(id, ...added)).error, null);
    const corrected = (await readRequest(id)).addons;
    assert.deepEqual(
      corrected.filter(({ addon_id }) => addon_id !== printedQr.id),
      agreed,
    );

    // Something sold per piece can become an option. An agreed quantity can still go down.
    const pieces = await createAddon('Pieces', { max_quantity: 5 });
    const several = await submit({
      chosen_addons: [{ addon_id: pieces.id, quantity: 4 }],
      reviewed_total_sen: PRICE + 800,
    });
    await changeAddon(pieces.id, { max_quantity: 1, group_id: group.id });
    assert.equal((await correctAddons(several, { addon_id: pieces.id, quantity: 2 })).error, null);
    const [kept] = (await readRequest(several)).addons;
    assert.deepEqual([kept.name, kept.quantity, kept.group_id], [pieces.name, 2, null]);

    // A booked option stays as agreed when its service is renamed.
    const { group: renamed, options } = await createService('Renamed', 500);
    const other = await submit({
      chosen_addons: [one(options[0])],
      reviewed_total_sen: PRICE + 500,
    });
    const rename = await admin.client
      .from('cfg_addon_group')
      .update({ name: `New ${renamed.name}` })
      .eq('id', renamed.id);
    assert.equal(rename.error, null);
    assert.equal((await readRequest(other)).addons[0].name, `${renamed.name}: ${options[0].name}`);
  });

  await t.test(
    'add-ons that were booked before a service do not allow two in new bookings',
    async () => {
      const [first, second] = [await createAddon('Early A'), await createAddon('Early B')];
      const both = {
        chosen_addons: [one(first), one(second)],
        reviewed_total_sen: PRICE + 400,
      };
      const early = await submit(both);
      const agreed = (await readRequest(early)).addons;
      const group = await createAddonGroup('Grandfathered');
      for (const { id } of [first, second]) {
        await changeAddon(id, { group_id: group.id, unit_price_sen: 900 });
      }

      const current = { ...both, reviewed_total_sen: PRICE + 1800 };
      for (const changes of [both, current].map(detailsOf)) {
        const byCustomer = await rpc('submit_booking_request', changes, couple);
        assert.equal(detailsCode(byCustomer), 'ADDON_OPTION_CONFLICT');
        const recorded = { target_customer_id: couple.id, ...changes };
        const byAdmin = await rpc('create_booking_request', recorded);
        assert.equal(detailsCode(byAdmin), 'ADDON_OPTION_CONFLICT');
      }
      // The earlier booking keeps both, at the agreed prices, and can still be paid.
      assert.deepEqual((await readRequest(early)).addons, agreed);
      assert.equal((await approve(early)).error, null);
      assert.equal((await confirm(early)).error, null);
    },
  );

  await t.test('options have a name per service and a quantity of 1', async () => {
    const [first, second] = [await createAddonGroup('Names A'), await createAddonGroup('Names B')];
    const name = `Standard ${printedQr.name}`;
    const insert = (row) =>
      admin.client.from('cfg_addon').insert({ name, unit_price_sen: 1, ...row });
    assert.equal((await insert({ group_id: first.id })).error, null);
    assert.equal((await insert({ group_id: second.id })).error, null);
    assert.equal((await insert({})).error, null);
    assert.equal((await insert({ group_id: first.id })).error?.code, '23505');
    assert.equal((await insert({})).error?.code, '23505');
    const many = await insert({ name: `Many ${name}`, group_id: first.id, max_quantity: 2 });
    assert.equal(many.error?.code, '23514');
    const move = await admin.client
      .from('cfg_addon')
      .update({ group_id: first.id })
      .eq('id', printedQr.id);
    assert.equal(move.error?.code, '23514', 'Printed QR is sold per piece');
  });

  await t.test('options are listed below their service in display order', async () => {
    const group = await createAddonGroup('Servings', { description: 'Per wedding' });
    // Alphabetically, 100 and 200 would come before 50.
    for (const [servings, display_order] of [
      [200, 3],
      [50, 1],
      [100, 2],
    ]) {
      await createAddon(`${servings} servings`, { group_id: group.id, display_order });
    }
    const { data } = await anonymous.rpc('list_public_addons');
    const start = data.findIndex(({ group_id }) => group_id === group.id);
    assert.deepEqual(
      data.slice(start, start + 3).map((row) => [parseInt(row.name), row.group_name]),
      [50, 100, 200].map((servings) => [servings, group.name]),
    );
    assert.equal(data[start].group_description, 'Per wedding');
    assert.equal(data.find(({ id }) => id === booth.id).group_name, null);
  });

  await t.test('only Admins manage services', async () => {
    const group = await createAddonGroup('Managed');
    const table = (client) => client.from('cfg_addon_group');
    const update = await table(admin.client).update({ description: 'New' }).eq('id', group.id);
    assert.equal(update.error, null);
    assert.equal((await table(admin.client).insert({ name: group.name })).error?.code, '23505');
    assert.equal((await table(admin.client).insert({ name: ' ' })).error?.code, '23514');
    assert.equal(
      (await table(admin.client).delete().eq('id', group.id)).error?.code,
      '42501',
      'Nobody deletes services',
    );

    assert.deepEqual((await table(couple.client).select('id')).data, []);
    assert.equal((await table(couple.client).insert({ name: 'X' })).error?.code, '42501');
    const change = await table(couple.client).update({ name: 'X' }).eq('id', group.id).select();
    assert.deepEqual(change.data, []);
    for (const client of [anonymous, trusted]) {
      assert.equal((await table(client).select('id')).error?.code, '42501');
    }

    const history = await queryLocalDatabase(
      `select action, actor_user_id, details -> 'before' ->> 'description' as before
       from public.aud_activity_log where details -> 'after' ->> 'id' = '${group.id}' order by id`,
    );
    assert.deepEqual(history, [
      { action: 'addon_group_created', actor_user_id: admin.id, before: null },
      { action: 'addon_group_updated', actor_user_id: admin.id, before: '' },
    ]);
  });

  const told = { customer_informed: true };
  const changePackage = (id, { id: new_package_id }) =>
    rpc('correct_request_package', { target_request_id: id, new_package_id });
  const recordsOf = async (id, action) =>
    (
      await queryLocalDatabase(
        `select actor_user_id, details::text as details from public.aud_activity_log
         where booking_request_id = '${id}' and action = '${action}' order by id`,
      )
    ).map((row) => ({ ...row, details: JSON.parse(row.details) }));

  await t.test('a changed total ends the approval and blocks the payment', async () => {
    const bigger = await createPackage('Bigger total', { status: 'active', price_sen: 9900 });
    for (const [correct, total] of [
      [(id) => correctAddons(id, one(booth)), PRICE + BOOTH_PRICE],
      [(id) => changePackage(id, bigger), 9900],
    ]) {
      const id = await record();
      assert.equal((await readRequest(id)).approved_total_sen, PRICE);
      assert.equal((await correct(id)).error, null);
      const changed = await readRequest(id);
      assert.deepEqual(
        [changed.status, changed.approved_total_sen, changed.total_sen],
        ['submitted', PRICE, total],
      );
      assert.equal(changed.customer_update_needed, true);
      assert.equal(detailsCode(await confirm(id, told)), 'REQUEST_NOT_APPROVED');
      assert.deepEqual(await eventsOf(id), []);

      assert.equal(detailsCode(await approve(id)), 'CUSTOMER_NOT_INFORMED');
      assert.equal((await readRequest(id)).status, 'submitted');
      assert.equal((await approve(id, told)).error, null);
      const approved = await readRequest(id);
      assert.deepEqual(
        [approved.status, approved.approved_total_sen, approved.customer_update_needed],
        ['approved', total, false],
      );
      assert.deepEqual(await recordsOf(id, 'request_reapproved'), [
        {
          actor_user_id: admin.id,
          details: {
            customer_informed: true,
            before: { total_sen: PRICE },
            after: { total_sen: total },
          },
        },
      ]);
      const booked = await confirm(id);
      assert.equal(booked.error, null);
      const history = await rpc('list_event_history', { target_event_id: booked.data });
      const again = history.data.find(({ action }) => action === 'request_reapproved');
      assert.deepEqual(again.changes, [{ field: 'total_sen', before: PRICE, after: total }]);
    }
  });

  await t.test('a correction records both packages and totals', async () => {
    const other = await createPackage('Recorded', { status: 'active', price_sen: 9900 });
    const id = await record();
    assert.equal((await changePackage(id, other)).error, null);
    const [{ details }] = await recordsOf(id, 'request_package_corrected');
    assert.deepEqual(details, {
      approval_ended: true,
      before: { package_id: onSale.id, package_name: onSale.name, total_sen: PRICE },
      after: { package_id: other.id, package_name: other.name, total_sen: 9900 },
    });
    assert.equal((await correctAddons(id, one(booth))).error, null);
    const [added] = await recordsOf(id, 'request_addons_corrected');
    assert.equal(added.details.approval_ended, false, 'It had ended before');
  });

  await t.test('a replacement at the same total still has to reach the customer', async () => {
    const { options } = await createService('Same price', 30000, 30000);
    const id = await record({
      chosen_addons: [one(options[0])],
      reviewed_total_sen: PRICE + 30000,
    });
    assert.equal((await correctAddons(id, one(options[1]))).error, null);
    const changed = await readRequest(id);
    assert.deepEqual([changed.status, changed.customer_update_needed], ['approved', true]);
    const own = (await rpc('list_own_bookings', {}, couple)).data.find((row) => row.id === id);
    assert.equal(own.customer_update_needed, true);
    assert.ok(own.addons[0].name.endsWith(options[1].name));

    assert.equal(detailsCode(await confirm(id)), 'CUSTOMER_NOT_INFORMED');
    assert.equal(
      detailsCode(await confirm(id, { customer_informed: null })),
      'CUSTOMER_NOT_INFORMED',
    );
    assert.deepEqual(await eventsOf(id), []);
    assert.equal((await confirm(id, told)).error, null);
    assert.equal((await readRequest(id)).customer_update_needed, false);
    const [{ details }] = await recordsOf(id, 'event_booked');
    assert.equal(details.customer_informed, true);
  });

  await t.test('a package at the same price also has to reach the customer', async () => {
    const twin = await createPackage('Twin', { status: 'active', price_sen: PRICE });
    const id = await record();
    assert.equal((await changePackage(id, twin)).error, null);
    assert.equal((await readRequest(id)).status, 'approved');
    assert.equal(detailsCode(await confirm(id)), 'CUSTOMER_NOT_INFORMED');
    assert.equal((await confirm(id, told)).error, null);
  });

  await t.test('a total that returns to the old amount still needs a new approval', async () => {
    const id = await record();
    assert.equal((await correctAddons(id, one(booth))).error, null);
    assert.equal((await correctAddons(id)).error, null);
    const request = await readRequest(id);
    assert.deepEqual([request.status, request.total_sen], ['submitted', PRICE]);
    assert.equal(request.approved_total_sen, PRICE);
    assert.equal(detailsCode(await approve(id)), 'CUSTOMER_NOT_INFORMED');
    assert.equal((await approve(id, told)).error, null);
  });

  await t.test('a confirmation never covers a change that was not seen', async () => {
    const id = await record();
    assert.equal((await correctAddons(id, one(booth))).error, null);
    const { version: reviewed_version } = await readRequest(id);
    assert.equal((await correctAddons(id, { addon_id: printedQr.id, quantity: 1 })).error, null);
    assert.equal(detailsCode(await approve(id, { reviewed_version, ...told })), 'REQUEST_CHANGED');
  });

  await t.test(
    'Admins read when a customer was told, in the booking and event history',
    async () => {
      const id = await record();
      assert.equal((await correctAddons(id, one(booth))).error, null);
      assert.equal((await approve(id, told)).error, null);
      const booking = await rpc('list_booking_history', { target_request_id: id });
      assert.equal(booking.error, null);
      assert.deepEqual(
        booking.data.map((row) => [row.action, row.actor_name, row.customer_informed]),
        [
          ['request_reapproved', 'Test admin', true],
          ['request_addons_corrected', 'Test admin', false],
          ['request_created', 'Test admin', false],
        ],
      );
      assert.ok(booking.data.every(({ created_at }) => !Number.isNaN(Date.parse(created_at))));
      assert.deepEqual(booking.data[1].changes, [
        { field: 'addons', before: null, after: `${booth.name} × 1` },
        { field: 'total_sen', before: PRICE, after: PRICE + BOOTH_PRICE },
      ]);

      const booked = await confirm(id);
      assert.equal(booked.error, null);
      const event = await rpc('list_event_history', { target_event_id: booked.data });
      const after = await rpc('list_booking_history', { target_request_id: id });
      assert.deepEqual(event.data, after.data);
      assert.deepEqual(
        [event.data[0].action, event.data[0].customer_informed],
        ['event_booked', false],
      );

      for (const { client } of [couple, { client: anonymous }, { client: trusted }]) {
        const refused = await client.rpc('list_booking_history', { target_request_id: id });
        assert.equal(refused.error?.code, '42501');
        const internal = await client.rpc('history_entries', {
          target_event_id: booked.data,
          target_request_id: id,
        });
        assert.ok(internal.error, 'Only the two Admin functions use it');
      }
    },
  );

  await t.test('approving a booking as it was sent needs no confirmation', async () => {
    const id = await submit(withAddons);
    const sent = await readRequest(id);
    assert.deepEqual([sent.approved_total_sen, sent.customer_update_needed], [null, false]);
    // Only the parameters that the website sent before this change.
    assert.equal((await approve(id)).error, null);
    const approved = await readRequest(id);
    assert.equal(approved.approved_total_sen, TOTAL);
    assert.equal(approved.version, sent.version, 'Approving does not change the version');
    assert.equal((await recordsOf(id, 'request_approved')).length, 1);
    assert.equal((await confirm(id)).error, null);
  });

  await t.test('changes before the first approval also have to reach the customer', async () => {
    const id = await submit(withAddons);
    assert.equal((await correctAddons(id, one(booth))).error, null);
    assert.equal(detailsCode(await approve(id)), 'CUSTOMER_NOT_INFORMED');
    assert.equal((await approve(id, told)).error, null);
    const [{ details }] = await recordsOf(id, 'request_approved');
    assert.deepEqual(details, { total_sen: PRICE + BOOTH_PRICE, customer_informed: true });
  });

  await t.test('correcting the wedding details keeps the approval', async () => {
    const id = await record();
    const { status, event_name, event_date } = await readRequest(id);
    const corrected = await rpc('correct_booking_request', {
      target_request_id: id,
      new_event_name: event_name,
      new_event_date: event_date,
      new_venue_name: 'Dewan Baru',
      attendance: 300,
      new_contact_phone: '60123456789',
    });
    assert.equal(corrected.error, null);
    const request = await readRequest(id);
    assert.deepEqual([request.status, request.customer_update_needed], [status, false]);
    assert.equal((await confirm(id)).error, null);
  });

  await t.test('customers see what they booked, but cannot change what was agreed', async () => {
    const cards = await createPackage('Cards', { status: 'active', printed_invitations: 20 });
    const id = await submit({ target_package_id: cards.id, reviewed_total_sen: 4900 });
    const { data } = await rpc('list_own_bookings', {}, couple);
    const own = data.find((row) => row.id === id);
    assert.deepEqual(
      [own.printed_invitations, own.storage_gb, own.approved_total_sen, own.customer_update_needed],
      [20, 10, null, false],
    );
    for (const changes of [{ approved_total_sen: 1 }, { customer_update_needed: false }]) {
      for (const { client } of [couple, admin, { client: trusted }]) {
        const { error } = await client.from('trn_booking_request').update(changes).eq('id', id);
        assert.equal(error?.code, '42501');
      }
    }
    for (const [name, parameters] of [
      ['approve_booking_request', { target_request_id: id, reviewed_version: 'x', ...told }],
      ['mark_booking_changed', { target_request_id: id }],
    ]) {
      for (const client of [couple.client, anonymous, trusted]) {
        const { error } = await client.rpc(name, parameters);
        assert.equal(error?.code, '42501', name);
      }
    }
    assert.equal(
      (await rpc('mark_booking_changed', { target_request_id: id })).error?.code,
      '42501',
      'Not even an Admin calls the inner step',
    );
  });

  await t.test('the simulated bank is gone', async () => {
    for (const name of ['start_payment', 'settle_payment', 'resolve_payment', 'create_booking']) {
      const { error } = await rpc(name, {}, { client: trusted });
      assert.equal(error?.code, 'PGRST202', name);
    }
  });

  await t.test('every booking gets its own permanent reference', async () => {
    const ids = await Promise.all([submit(), submit(), record(), record(), submit()]);
    const references = await Promise.all(ids.map(async (id) => (await readRequest(id)).reference));
    assert.equal(new Set(references).size, 5);
    const year = dateFromToday(0).slice(0, 4);
    for (const reference of references) {
      assert.match(reference, new RegExp(`^VWD-${year}-\\d{6,}$`));
    }

    // Also the database owner cannot change what a reference is made of.
    for (const change of [
      "created_at = '2020-01-01'",
      'booking_number = default',
      'id = gen_random_uuid()',
    ]) {
      await assert.rejects(
        changeLocalDatabase([
          `update public.trn_booking_request set ${change} where id = '${ids[0]}'`,
        ]),
        /cannot change/,
        change,
      );
    }
    for (const { client } of [couple, admin, { client: trusted }]) {
      const attempt = await client
        .from('trn_booking_request')
        .update({ reference: 'VWD-2026-000001' })
        .eq('id', ids[0]);
      assert.notEqual(attempt.error, null);
    }
    assert.equal((await readRequest(ids[0])).reference, references[0]);
  });

  await t.test('a reference and version survive approval, payment and closing', async () => {
    const paid = await submit();
    const { reference, version } = await readRequest(paid);
    assert.match(reference, /^VWD-/);
    assert.equal((await approve(paid)).error, null);
    assert.equal((await readRequest(paid)).version, version);
    const { data: eventId } = await confirm(paid);
    const cancel = { target_event_id: eventId, change_reason: 'Called off' };
    assert.equal((await rpc('cancel_event', cancel)).error, null);
    assert.equal((await readRequest(paid)).reference, reference);

    const declined = await record();
    const before = (await readRequest(declined)).reference;
    const decline = { target_request_id: declined, change_reason: 'Not available' };
    assert.equal((await rpc('decline_booking_request', decline)).error, null);
    assert.equal((await readRequest(declined)).reference, before);

    const withdrawn = await submit();
    const own = (await readRequest(withdrawn)).reference;
    const withdraw = { target_request_id: withdrawn };
    assert.equal((await rpc('withdraw_booking_request', withdraw, couple)).error, null);
    assert.equal((await readRequest(withdrawn)).reference, own);
  });

  await t.test('the year in a reference changes at midnight in Malaysia', async () => {
    const insert = (name, createdAt) =>
      `insert into public.trn_booking_request
         (customer_id, event_name, event_date, venue_name, expected_attendance, created_at)
       values ('${couple.id}', '${name}', '2090-01-01', 'Dewan', 1, '${createdAt}')`;
    await changeLocalDatabase([
      insert('Last second of 2025', '2025-12-31T15:59:59Z'),
      insert('First second of 2026', '2025-12-31T16:00:00Z'),
    ]);
    const { data } = await rpc('list_own_bookings', {}, couple);
    const yearOf = (name) =>
      data.find((booking) => booking.event_name === name).reference.slice(0, 9);
    assert.equal(yearOf('Last second of 2025'), 'VWD-2025-');
    assert.equal(yearOf('First second of 2026'), 'VWD-2026-');
  });

  await t.test('corrections never change a reference', async () => {
    const id = await submit();
    const { reference } = await readRequest(id);
    assert.match(reference, /^VWD-/);
    const other = await createPackage('Other', { status: 'active', price_sen: 9900 });
    const target_request_id = id;
    for (const [name, parameters] of [
      [
        'correct_booking_request',
        {
          target_request_id,
          new_event_name: `Resepsi ${randomUUID().slice(0, 8)}`,
          new_event_date: dateFromToday(400),
          new_venue_name: 'Dewan Baru',
          attendance: 500,
          new_contact_phone: '60198765432',
        },
      ],
      ['correct_request_package', { target_request_id, new_package_id: other.id }],
      ['correct_booking_addons', { target_request_id, chosen_addons: bothAddons }],
    ]) {
      const before = await readRequest(id);
      assert.equal((await rpc(name, parameters)).error, null, name);
      const after = await readRequest(id);
      assert.notEqual(after.version, before.version, `${name} changed the booking`);
      assert.equal(after.reference, reference, name);
    }
  });

  await t.test(
    'no API role can use or move the number sequence, and bookings still work',
    async () => {
      const granted = await queryLocalDatabase(
        `select role, privilege
       from unnest(array['anon', 'authenticated', 'service_role']) as role,
         unnest(array['USAGE', 'SELECT', 'UPDATE']) as privilege
       where has_sequence_privilege(
         role, pg_get_serial_sequence('public.trn_booking_request', 'booking_number'), privilege)`,
      );
      assert.deepEqual(granted, []);
      for (const id of [await submit(), await record()]) {
        assert.match((await readRequest(id)).reference, /^VWD-/);
      }
    },
  );

  await t.test('an Admin finds a booking by its reference, and nobody else can', async () => {
    const id = await submit();
    const { reference } = await readRequest(id);
    const find = async (reference_search) =>
      (await rpc('list_booking_requests', { reference_search, page_limit: 100 })).data;
    for (const term of [
      reference,
      ` ${reference.toLowerCase()} `,
      reference.replaceAll('-', ' '),
    ]) {
      assert.deepEqual(
        (await find(term)).map((request) => request.id),
        [id],
        term,
      );
    }
    assert.ok((await find(reference.slice(-6))).some((request) => request.id === id));
    for (const nothing of ['%', '_', '--', 'VWD-1999-000001']) {
      assert.deepEqual(await find(nothing), [], nothing);
    }
    assert.ok((await find('  ')).length > 1, 'An empty search lists everything');

    // A search obeys the same paging and filters as the list.
    const year = reference.slice(0, 8);
    const page = async (page_offset, filter = {}) =>
      (
        await rpc('list_booking_requests', {
          reference_search: year,
          page_limit: 1,
          page_offset,
          ...filter,
        })
      ).data;
    const [first, second] = [await page(0), await page(1)];
    assert.deepEqual([first.length, second.length], [1, 1]);
    assert.notEqual(first[0].id, second[0].id);
    const ofCustomer = { reference_search: reference, target_customer_id: otherCouple.id };
    assert.deepEqual((await rpc('list_booking_requests', ofCustomer)).data, []);
    const booked = { reference_search: reference, request_status: 'booked' };
    assert.deepEqual((await rpc('list_booking_requests', booked)).data, []);

    const search = { reference_search: reference };
    for (const account of [{ client: anonymous }, couple, { client: trusted }]) {
      assert.equal((await rpc('list_booking_requests', search, account)).error?.code, '42501');
    }
    const own = await rpc('list_own_bookings', {}, couple);
    assert.equal(own.data.find((booking) => booking.id === id).reference, reference);
    const foreign = await otherCouple.client
      .from('trn_booking_request')
      .select('id')
      .eq('reference', reference);
    assert.deepEqual(foreign.data, []);
  });

  await t.test('a booking reference is never accepted as a payment reference', async () => {
    const id = await record();
    const { reference } = await readRequest(id);
    for (const paid_reference of [
      reference,
      ` ${reference.toLowerCase()} `,
      reference.replaceAll('-', ' '),
    ]) {
      assert.equal(detailsCode(await confirm(id, { paid_reference })), 'BOOKING_REFERENCE_GIVEN');
    }
    assert.deepEqual(await eventsOf(id), []);
    // Banks can put the customer's text next to their own reference.
    const booked = await confirm(id, { paid_reference: `MBB-${randomUUID()} ${reference}` });
    assert.equal(booked.error, null);

    const [purchase] = (await readEvent(booked.data)).trn_event_purchase;
    const corrected = await rpc('correct_payment', {
      target_purchase_id: purchase.id,
      new_reference: reference,
      new_paid_on: purchase.purchased_on,
      change_reason: 'Typing mistake',
    });
    assert.equal(detailsCode(corrected), 'BOOKING_REFERENCE_GIVEN');
    const larger = await createPackage('Larger', { storage_allocation_gb: 60 });
    const upgrade = await rpc('upgrade_event', {
      target_event_id: booked.data,
      target_package_id: larger.id,
      paid_amount_sen: 3000,
      paid_reference: reference,
      paid_on: dateFromToday(0),
    });
    assert.equal(detailsCode(upgrade), 'BOOKING_REFERENCE_GIVEN');
  });
});
