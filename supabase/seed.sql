-- Development data only. Prices, features, periods and storage are placeholders, not commercial offers.
-- Safe to run again: existing packages and add-ons are left as they are.

insert into public.cfg_package (
    id, name, description, recommended_for, price_sen, upload_days, retention_days, features, themes,
    photo_filters, storage_allocation_gb, status, badge, display_order
)
values
    (
        '00000000-0000-4000-8000-000000000001', 'Essential', 'For a nikah or small majlis', 'Up to 300 guests',
        4900, 3, 14, '{invitation,qr,camera,gallery_upload,wishes,guest_album,download}',
        '{ivory}', '{original,signature,monochrome}', 10, 'active', null, 1
    ),
    (
        '00000000-0000-4000-8000-000000000002', 'Signature', 'For a full majlis', 'Up to 500 guests',
        7900, 7, 30, '{invitation,qr,camera,gallery_upload,wishes,guest_album,download}',
        '{ivory,glasshouse}', '{original,signature,heritage,editorial,monochrome,golden_hour}',
        30, 'active', 'recommended', 2
    ),
    (
        '00000000-0000-4000-8000-000000000003', 'Ultimate', 'For a large celebration', 'Any number of guests',
        14900, 30, 90, '{invitation,qr,camera,gallery_upload,wishes,guest_album,download}', enum_range(null::public.wedding_theme),
        enum_range(null::public.photo_filter), 60, 'active', null, 3
    )
on conflict (name) do nothing;

insert into public.cfg_addon (id, name, description, unit_price_sen, max_quantity, status)
values
    (
        '00000000-0000-4000-8000-000000000011', 'Printed QR code',
        'A printed card with your QR code for guest tables', 200, 100, 'active'
    ),
    (
        '00000000-0000-4000-8000-000000000012', 'Welcome board',
        'A printed board with your QR code for the entrance', 12000, 1, 'active'
    ),
    (
        '00000000-0000-4000-8000-000000000013', 'Ice cream booth', 'An ice cream booth at your venue', 45000, 1,
        'active'
    )
on conflict (name) do nothing;

-- Publishing starts paused in every new database. Local testing needs it.
update public.cfg_business_setting set publishing_enabled = true;
