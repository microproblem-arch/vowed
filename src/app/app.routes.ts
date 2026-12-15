import { Routes } from '@angular/router';
import { LoginComponent } from './features/auth/login.component';
import { GuestAlbumComponent } from './features/guest-album/guest-album.component';
import { GuestExperienceComponent } from './features/guest-experience/guest-experience.component';
import { GuestGalleryComponent } from './features/guest-gallery/guest-gallery.component';
import { GuestWishesPageComponent } from './features/guest-wishes-page/guest-wishes-page.component';
import { portalRoutes } from './features/portal/portal.routes';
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
  { path: 'login', component: LoginComponent, title: 'Vowed | Log in' },
  ...portalRoutes,
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', component: HomeComponent, title: 'Vowed | Wedding memories' },
      { path: '**', component: NotFoundComponent, title: 'Vowed | Page not found' },
    ],
  },
];
