/**
 * SAMPLE DATA ONLY for the Admin dashboard and events directory until reporting exists.
 * Every page that shows these values carries a "Sample" badge.
 */
import { BookingStatus } from '../../core/models/booking.model';

export interface AdminEventRow {
  id: string;
  eventName: string;
  customer: string;
  date: string;
  packageName: string;
  status: BookingStatus;
  storagePercent: number;
}

export const SAMPLE_ADMIN_EVENTS: readonly AdminEventRow[] = [
  {
    id: 'b2',
    eventName: 'Sofea & Irfan · Sanding',
    customer: 'Sofea Aziz',
    date: '12 Sep 2027',
    packageName: 'Classic',
    status: 'published',
    storagePercent: 63,
  },
  {
    id: 'b3',
    eventName: 'Sofea & Irfan · Tandang',
    customer: 'Sofea Aziz',
    date: '26 Sep 2027',
    packageName: 'Grand',
    status: 'draft',
    storagePercent: 0,
  },
  {
    id: 'b4',
    eventName: 'Najwa & Farhan · Sanding',
    customer: 'Najwa Rahim',
    date: '18 Oct 2026',
    packageName: 'Classic',
    status: 'completed',
    storagePercent: 94,
  },
  {
    id: 'b5',
    eventName: 'Aisyah & Amir · Majlis',
    customer: 'Aisyah Kamal',
    date: '25 Oct 2026',
    packageName: 'Grand',
    status: 'completed',
    storagePercent: 81,
  },
  {
    id: 'b1',
    eventName: 'Sofea & Irfan · Nikah',
    customer: 'Sofea Aziz',
    date: '[Date]',
    packageName: 'Intimate',
    status: 'completed',
    storagePercent: 52,
  },
];

export const SAMPLE_ADMIN_DASHBOARD = {
  stats: {
    customers: 48,
    customersThisMonth: 3,
    events: 61,
    published: 22,
    upcoming: 9,
    storageUsedGb: 214,
    storageAllocatedGb: 640,
  },
  recentCustomers: [
    { name: 'Sofea Aziz', email: 'sofea@example.com', created: '2 Dec 2026' },
    { name: 'Nurul Huda', email: 'nurul@example.com', created: '28 Nov 2026' },
    { name: 'Hakim Rahman', email: 'hakim@example.com', created: '21 Nov 2026' },
  ],
  activity: [
    { action: 'Customer account created', subject: 'Sofea Aziz', time: '2 h ago' },
    { action: 'Event published', subject: 'Sofea & Irfan · Sanding', time: '5 h ago' },
    { action: 'Event created', subject: 'Sofea & Irfan · Tandang', time: 'Yesterday' },
    {
      action: 'Storage allocation updated',
      subject: 'Najwa & Farhan · Sanding',
      time: '2 days ago',
    },
  ],
  followUp: { customer: 'Nurul Huda', note: 'created, invitation email needs follow-up' },
};

/** Storage use at or above this percentage needs an Admin's attention. */
export const STORAGE_WATCH_PERCENT = 80;

export const BOOKING_STATUS_CHIP = {
  draft: { kind: 'draft', label: 'Draft' },
  published: { kind: 'live', label: 'Published' },
  completed: { kind: 'completed', label: 'Completed' },
} as const;
