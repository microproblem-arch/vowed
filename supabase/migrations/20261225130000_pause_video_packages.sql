-- Videos are not built yet, so no package may offer them. Bookings and events keep what was agreed, because
-- each has its own copy. To sell videos again, drop the constraint in the release that makes them work.

-- The history trigger records each changed package.
update public.cfg_package
set features = array_remove(features, 'video')
where 'video' = any (features);

alter table public.cfg_package
    add constraint cfg_package_video_paused check (not 'video' = any (features));
