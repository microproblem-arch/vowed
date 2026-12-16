import { Routes } from '@angular/router';
import { PORTAL_PATH_BY_ROLE } from './core/auth/portal-role';
import { GuestAlbumComponent } from './features/guest-album/guest-album.component';
import { GuestExperienceComponent } from './features/guest-experience/guest-experience.component';
import { GuestGalleryComponent } from './features/guest-gallery/guest-gallery.component';
import { GuestWishesPageComponent } from './features/guest-wishes-page/guest-wishes-page.component';
import { HomeComponent } from './features/public/home.component';
import { NotFoundComponent } from './features/public/not-found.component';
import { PublicLayoutComponent } from './features/public/public-layout.component';
import { WeddingLandingComponent } from './features/wedding-landing/wedding-landing.component';

export const routes: Routes = [
  {
    path: 'e/:eventSlug/guest/gallery',
    component: GuestGalleryComponent,
    title: 'Vowed | Pilih dari galeri',
  },
  {
    path: 'e/:eventSlug/guest/album',
    component: GuestAlbumComponent,
    title: 'Vowed | Album sementara',
  },
  {
    path: 'e/:eventSlug/guest/wishes',
    component: GuestWishesPageComponent,
    title: 'Vowed | Hantar ucapan',
  },
  {
    path: 'e/:eventSlug/guest',
    component: GuestExperienceComponent,
    title: 'Vowed | Guest memories',
  },
  {
    path: 'e/:eventSlug',
    component: WeddingLandingComponent,
    title: 'Vowed | Wedding celebration',
  },
  {
    path: 'login',
    title: 'Vowed | Log in',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'activate-account',
    title: 'Vowed | Activate account',
    loadComponent: () =>
      import('./features/auth/activate-account.component').then((m) => m.ActivateAccountComponent),
  },
  {
    path: PORTAL_PATH_BY_ROLE.ADMIN,
    loadChildren: () => import('./features/portal/portal.routes').then((m) => m.adminRoutes),
  },
  {
    path: PORTAL_PATH_BY_ROLE.COUPLE,
    loadChildren: () => import('./features/portal/portal.routes').then((m) => m.coupleRoutes),
  },
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', component: HomeComponent, title: 'Vowed | Wedding memories' },
      { path: '**', component: NotFoundComponent, title: 'Vowed | Page not found' },
    ],
  },
];
