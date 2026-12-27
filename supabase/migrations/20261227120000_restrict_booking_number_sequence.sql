-- Only the booking functions create bookings, and they run as the owner. No API role needs the sequence, and
-- moving it back would make new bookings fail.
revoke all on sequence public.trn_booking_request_booking_number_seq
from public, anon, authenticated, service_role;
