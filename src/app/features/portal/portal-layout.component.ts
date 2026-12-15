import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './portal-layout.component.html',
  styleUrl: './portal-layout.component.scss',
})
export class PortalLayoutComponent {
  private readonly route = inject(ActivatedRoute).snapshot;

  protected readonly title = this.route.title;
  protected readonly isCouplePortal = this.route.routeConfig?.path === 'couple';
  protected readonly pages =
    this.route.routeConfig?.children?.filter((page) => page.path && page.title) ?? [];
}
