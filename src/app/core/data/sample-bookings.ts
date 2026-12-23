/**
 * SAMPLE DATA ONLY, for the packages of the demo.
 * Prices and limits are placeholders, not business decisions. Screens that read this file show a
 * "Sample" badge.
 */
import { ServicePackage } from '../models/booking.model';

export const SAMPLE_PACKAGES: readonly ServicePackage[] = [
  {
    id: 'intimate',
    name: 'Intimate',
    description: 'Nikah or a small majlis',
    priceSen: 69000,
    guestCapacity: 150,
    photosPerGuest: 15,
    retentionMonths: 3,
    features: ['invitation', 'qr', 'camera', 'wishes'],
    themes: ['glasshouse', 'ivory'],
    internalStorageGb: 4,
    recommendedFor: 'Up to 150 guests',
    status: 'active',
  },
  {
    id: 'classic',
    name: 'Classic',
    description: 'Sanding or a full majlis',
    priceSen: 129000,
    guestCapacity: 500,
    photosPerGuest: 20,
    retentionMonths: 6,
    features: ['invitation', 'qr', 'camera', 'wishes', 'guestAlbum', 'download'],
    themes: ['glasshouse', 'rose', 'ivory'],
    internalStorageGb: 15,
    recommendedFor: '300 to 500 guests',
    status: 'active',
  },
  {
    id: 'grand',
    name: 'Grand',
    description: 'Large sanding or tandang',
    priceSen: 249000,
    guestCapacity: 1000,
    photosPerGuest: 30,
    retentionMonths: 12,
    features: ['invitation', 'qr', 'camera', 'wishes', 'guestAlbum', 'download'],
    themes: ['glasshouse', 'rose', 'ivory'],
    internalStorageGb: 45,
    recommendedFor: '500 to 1,000 guests',
    status: 'active',
  },
  {
    id: 'festive',
    name: 'Festive',
    description: 'Seasonal offer, not on sale',
    priceSen: 189000,
    guestCapacity: 700,
    photosPerGuest: 25,
    retentionMonths: 6,
    features: ['invitation', 'qr', 'camera', 'wishes', 'guestAlbum', 'download'],
    themes: ['glasshouse', 'rose', 'ivory'],
    internalStorageGb: 27,
    recommendedFor: '500 to 700 guests',
    status: 'hidden',
  },
];
