import { Routes } from '@angular/router';
import { portalAccessGuard } from '../../core/auth/portal-access.guard';
import { PortalLayoutComponent } from './portal-layout.component';

// Portal pages stay direct children of their layout because portalAccessGuard reads the required
// role from the activated route's parent. Only children with a title and no `/` in their path
// appear in the navigation; nested pages stay under their section's link.

export const adminRoutes: Routes = [
  {
    path: '',
    title: 'Admin portal',
    component: PortalLayoutComponent,
    canActivateChild: [portalAccessGuard],
    data: { requiredRole: 'ADMIN' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'bookings' },
      // AdminDashboardComponent and StorageMonitoringComponent only show sample data. Give them their
      // routes back once they read real records. Until then, old links lead to the bookings.
      { path: 'dashboard', redirectTo: 'bookings' },
      { path: 'storage', redirectTo: 'bookings' },
      {
        path: 'customers',
        title: 'Customers',
        data: { icon: 'customers' },
        loadComponent: () =>
          import('../customers/customer-directory.component').then(
            (m) => m.CustomerDirectoryComponent,
          ),
      },
      {
        path: 'customers/:customerId',
        title: 'Customer details',
        loadComponent: () =>
          import('../customers/customer-detail.component').then((m) => m.CustomerDetailComponent),
      },
      {
        path: 'customers/:customerId/bookings',
        title: 'Event bookings',
        loadComponent: () =>
          import('../bookings/customer-bookings.component').then(
            (m) => m.CustomerBookingsComponent,
          ),
      },
      {
        path: 'customers/:customerId/bookings/new',
        title: 'New event booking',
        loadComponent: () =>
          import('../bookings/new-booking.component').then((m) => m.NewBookingComponent),
      },
      {
        path: 'bookings',
        title: 'Bookings',
        data: { icon: 'list' },
        loadComponent: () =>
          import('../bookings/booking-list.component').then((m) => m.BookingListComponent),
      },
      {
        path: 'bookings/:requestId',
        title: 'Booking',
        loadComponent: () =>
          import('../bookings/booking-request.component').then((m) => m.BookingRequestComponent),
      },
      {
        path: 'events',
        title: 'Events',
        data: { icon: 'event' },
        loadComponent: () =>
          import('../events/event-list.component').then((m) => m.EventListComponent),
      },
      {
        path: 'events/:eventId',
        title: 'Event',
        loadComponent: () =>
          import('../events/event-detail.component').then((m) => m.EventDetailComponent),
      },
      {
        path: 'packages',
        title: 'Packages',
        data: { icon: 'package' },
        loadComponent: () =>
          import('../packages/package-directory.component').then(
            (m) => m.PackageDirectoryComponent,
          ),
      },
      {
        path: 'packages/new',
        title: 'Create package',
        loadComponent: () =>
          import('../packages/package-edit.component').then((m) => m.PackageEditComponent),
      },
      {
        path: 'packages/:packageId',
        title: 'Edit package',
        loadComponent: () =>
          import('../packages/package-edit.component').then((m) => m.PackageEditComponent),
      },
      {
        path: 'addons',
        title: 'Add-ons',
        data: { icon: 'plus' },
        loadComponent: () =>
          import('../addons/addon-directory.component').then((m) => m.AddonDirectoryComponent),
      },
      {
        path: 'addons/new',
        title: 'Create add-on',
        loadComponent: () =>
          import('../addons/addon-edit.component').then((m) => m.AddonEditComponent),
      },
      {
        path: 'addons/groups/new',
        title: 'Create service',
        loadComponent: () =>
          import('../addons/addon-group-edit.component').then((m) => m.AddonGroupEditComponent),
      },
      {
        path: 'addons/groups/:groupId',
        title: 'Edit service',
        loadComponent: () =>
          import('../addons/addon-group-edit.component').then((m) => m.AddonGroupEditComponent),
      },
      {
        path: 'addons/:addonId',
        title: 'Edit add-on',
        loadComponent: () =>
          import('../addons/addon-edit.component').then((m) => m.AddonEditComponent),
      },
      {
        path: 'settings',
        title: 'Settings',
        data: { icon: 'settings' },
        loadComponent: () =>
          import('../settings/admin-settings.component').then((m) => m.AdminSettingsComponent),
      },
    ],
  },
];

// `navGroup` splits the Couple navigation into account pages and pages about the selected event.
export const coupleRoutes: Routes = [
  {
    path: '',
    title: 'Couple portal',
    component: PortalLayoutComponent,
    canActivateChild: [portalAccessGuard],
    data: { requiredRole: 'COUPLE' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        data: { icon: 'dashboard', navGroup: 'account' },
        loadComponent: () =>
          import('../couple/couple-dashboard.component').then((m) => m.CoupleDashboardComponent),
      },
      {
        path: 'events',
        title: 'My events',
        data: { icon: 'calendar', navGroup: 'account' },
        loadComponent: () =>
          import('../couple/couple-events.component').then((m) => m.CoupleEventsComponent),
      },
      {
        path: 'bookings',
        title: 'Bookings and payment',
        data: { icon: 'list', navGroup: 'account' },
        loadComponent: () =>
          import('../payments/own-bookings.component').then((m) => m.OwnBookingsComponent),
      },
      {
        path: 'bookings/new',
        title: 'New booking',
        loadComponent: () =>
          import('../payments/request-booking.component').then((m) => m.RequestBookingComponent),
      },
      {
        path: 'account',
        title: 'Account settings',
        data: { icon: 'customers', navGroup: 'account' },
        loadComponent: () =>
          import('../couple/couple-account.component').then((m) => m.CoupleAccountComponent),
      },
      {
        path: 'event',
        title: 'Event details',
        data: { icon: 'event', navGroup: 'event' },
        loadComponent: () =>
          import('../couple/couple-event-details.component').then(
            (m) => m.CoupleEventDetailsComponent,
          ),
      },
      {
        path: 'invitation',
        title: 'Invitation',
        data: { icon: 'mail', navGroup: 'event' },
        loadComponent: () =>
          import('../couple/couple-invitation.component').then((m) => m.CoupleInvitationComponent),
      },
      {
        path: 'album',
        title: 'Guest album',
        data: { icon: 'album', navGroup: 'event' },
        loadComponent: () =>
          import('../couple/couple-album.component').then((m) => m.CoupleAlbumComponent),
      },
      {
        path: 'album/:eventId/:guestId',
        title: 'Guest photos',
        loadComponent: () =>
          import('../couple/couple-guest-album.component').then((m) => m.CoupleGuestAlbumComponent),
      },
      {
        path: 'wishes',
        title: 'Guest wishes',
        data: { icon: 'wishes', navGroup: 'event' },
        loadComponent: () =>
          import('../couple/couple-wishes.component').then((m) => m.CoupleWishesComponent),
      },
      {
        path: 'package',
        title: 'Package',
        data: { icon: 'package', navGroup: 'event' },
        loadComponent: () =>
          import('../couple/couple-package.component').then((m) => m.CouplePackageComponent),
      },
      { path: 'package/request', redirectTo: 'bookings/new' },
      {
        path: 'sharing',
        title: 'Guest sharing',
        data: { icon: 'settings', navGroup: 'event' },
        loadComponent: () =>
          import('../couple/couple-sharing.component').then((m) => m.CoupleSharingComponent),
      },
    ],
  },
];
