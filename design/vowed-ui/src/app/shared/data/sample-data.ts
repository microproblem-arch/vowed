/**
 * SAMPLE DATA ONLY. Every value here is a placeholder for the design and must be
 * replaced by Supabase queries. Prices and limits are not final business decisions.
 * Screens show a "Sample" badge while they read from this file.
 */
import { EventBooking, GuestUploadSummary, ServicePackage } from '../models/vowed.models';

export const SAMPLE_PACKAGES: ServicePackage[] = [
  {
    id: 'intimate', name: 'Intimate', description: 'Nikah or a small majlis', priceSen: 69000,
    guestCapacity: 150, photosPerGuest: 15, retentionMonths: 3,
    features: ['invitation', 'qr', 'camera', 'wishes'], themes: ['glasshouse', 'ivory'],
    internalStorageGb: 4, recommendedFor: 'Up to 150 guests', status: 'active',
  },
  {
    id: 'classic', name: 'Classic', description: 'Sanding or a full majlis', priceSen: 129000,
    guestCapacity: 500, photosPerGuest: 20, retentionMonths: 6,
    features: ['invitation', 'qr', 'camera', 'wishes', 'guestAlbum', 'download'],
    themes: ['glasshouse', 'rose', 'ivory'], internalStorageGb: 15,
    recommendedFor: '300 to 500 guests', status: 'active',
  },
  {
    id: 'grand', name: 'Grand', description: 'Large sanding or tandang', priceSen: 249000,
    guestCapacity: 1000, photosPerGuest: 30, retentionMonths: 12,
    features: ['invitation', 'qr', 'camera', 'wishes', 'guestAlbum', 'download'],
    themes: ['glasshouse', 'rose', 'ivory'], internalStorageGb: 45,
    recommendedFor: '500 to 1,000 guests', status: 'active',
  },
  {
    id: 'festive', name: 'Festive', description: 'Seasonal offer, not on sale', priceSen: 189000,
    guestCapacity: 700, photosPerGuest: 25, retentionMonths: 6,
    features: ['invitation', 'qr', 'camera', 'wishes', 'guestAlbum', 'download'],
    themes: ['glasshouse', 'rose', 'ivory'], internalStorageGb: 27,
    recommendedFor: '500 to 700 guests', status: 'hidden',
  },
];

export const SAMPLE_BOOKINGS: EventBooking[] = [
  {
    id: 'b1', customerId: 'c1', eventName: 'Nikah', eventDate: '[Date]', packageId: 'intimate',
    packageName: 'Intimate', status: 'completed', expectedAttendance: 120, guestCapacity: 150,
    photosPerGuest: 15, retentionMonths: 3, internalStorageGb: 4, usedStorageGb: 2.1,
  },
  {
    id: 'b2', customerId: 'c1', eventName: 'Sanding', eventDate: '[Date]', packageId: 'classic',
    packageName: 'Classic', status: 'published', expectedAttendance: 480, guestCapacity: 500,
    photosPerGuest: 20, retentionMonths: 6, internalStorageGb: 15, usedStorageGb: 9.4,
    publishedAt: '[date]',
  },
  {
    id: 'b3', customerId: 'c1', eventName: 'Tandang', eventDate: '[Date]', packageId: 'grand',
    packageName: 'Grand', status: 'draft', expectedAttendance: 900, guestCapacity: 1000,
    photosPerGuest: 30, retentionMonths: 12, internalStorageGb: 45, usedStorageGb: 0,
  },
];

export const SAMPLE_UPLOADS: GuestUploadSummary = {
  photosShared: 3420, guestsJoined: 236, contributingGuests: 188, wishes: 86,
};

export const SAMPLE_COUPLE = { bride: 'Sofea', groom: 'Irfan', date: new Date(2027, 8, 12), place: 'Kuala Lumpur' };
