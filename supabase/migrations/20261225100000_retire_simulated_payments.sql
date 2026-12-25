-- Customers pay Dua Dara directly, and an Admin confirms the payment. Removes the simulated FPX bank.
-- Every payment attempt stays on record, and purchases made with the test bank still never count as revenue.

-- 1. Payments that were still open -------------------------------------------------------------------

update public.trn_payment set status = 'cancelled', updated_at = now() where status in ('started', 'pending');
update public.trn_payment set status = 'resolved', updated_at = now() where status = 'review';

-- Nothing reads this any more. The rows stay, because the recorded payments refer to them.
update public.cfg_payment_provider set allowed_server_url = null;

-- 2. Functions ---------------------------------------------------------------------------------------

drop trigger trn_booking_request_close_open_payment on public.trn_booking_request;
drop function public.close_open_payment();
drop function public.settle_payment(text, text, text, text, integer);
drop function public.save_payment_checkout(uuid, text, text);
drop function public.start_payment(text, uuid, uuid);
drop function public.resolve_payment(uuid, text);

-- 3. Features of every package -----------------------------------------------------------------------

-- Bookings that were already sent keep the contents they were agreed with.
update public.cfg_package
set features = array(select distinct unnest(features || '{qr,download}'::public.package_feature[]) order by 1)
where not features @> '{qr,download}';

alter table public.cfg_package
    add constraint cfg_package_standard_features check (features @> '{qr,download}');
