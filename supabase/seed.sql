-- Development data only. Prices, features, periods and storage are placeholders, not commercial offers.
-- Safe to run again: existing packages are left as they are.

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
        7900, 7, 30, '{invitation,qr,camera,gallery_upload,video,wishes,guest_album,download}',
        '{ivory,glasshouse}', '{original,signature,heritage,editorial,monochrome,golden_hour}',
        30, 'active', 'recommended', 2
    ),
    (
        '00000000-0000-4000-8000-000000000003', 'Ultimate', 'For a large celebration', 'Any number of guests',
        14900, 30, 90, enum_range(null::public.package_feature), enum_range(null::public.wedding_theme),
        enum_range(null::public.photo_filter), 60, 'active', null, 3
    )
on conflict (name) do nothing;

-- Allows the simulated bank on the local stack. This is the address that local functions see. Never run this
-- file on a hosted project.
update public.cfg_payment_provider set allowed_server_url = 'http://kong:8000' where name = 'mock_fpx';
