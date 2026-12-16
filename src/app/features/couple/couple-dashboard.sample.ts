// Placeholder content for the Couple portal until event, album and wishes data are available.
// Replace these values with data from the event backend; keep the shapes as the view contract.

export interface SampleEvent {
  coupleNames: string;
  weddingDate: Date;
  status: string;
}

export interface ChecklistItem {
  label: string;
  done: boolean;
}

export interface UpcomingItem {
  title: string;
  detail: string;
  date: Date | null;
}

export interface ActivityItem {
  guestName: string;
  action: string;
  section: string;
  time: string;
}

export const SAMPLE_EVENT: SampleEvent = {
  coupleNames: 'Najwa & Farhan',
  weddingDate: new Date(2027, 3, 10),
  status: 'Draft',
};

export const SAMPLE_DASHBOARD = {
  notices: [
    'Add your venue to finish setting up your invitation.',
    '12 new guest wishes are waiting for you.',
  ],
  photos: { count: 248, sharingGuests: 63, openedGuests: 84, today: 18 },
  wishes: { count: 41, read: 29 },
  storage: { usedGb: 3.6, totalGb: 10 },
  checklist: [
    { label: 'Add your names and wedding date', done: true },
    { label: 'Choose an invitation theme', done: true },
    { label: 'Write your invitation message', done: true },
    { label: 'Choose the invitation language', done: true },
    { label: 'Add your venue', done: false },
  ] satisfies ChecklistItem[],
  upcoming: [
    {
      title: 'Publish your invitation',
      detail: 'Guests can join once it is published',
      date: new Date(2027, 2, 27),
    },
    { title: 'Wedding day', detail: 'Guests share photos and wishes', date: new Date(2027, 3, 10) },
    { title: 'Download your album', detail: 'Available after the wedding', date: null },
  ] satisfies UpcomingItem[],
  activity: [
    { guestName: 'Aisyah', action: 'shared 6 photos', section: 'Guest album', time: '5 min ago' },
    { guestName: 'Hakim', action: 'left a wish', section: 'Guest wishes', time: '22 min ago' },
    { guestName: 'Mei Ling', action: 'shared 3 photos', section: 'Guest album', time: '1 hr ago' },
  ] satisfies ActivityItem[],
};
