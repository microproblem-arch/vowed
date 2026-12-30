import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon.component';

/** The card of the login, code and activation pages. The page provides a heading with id auth-title. */
@Component({
  selector: 'app-auth-layout',
  imports: [IconComponent, RouterLink],
  template: `
    <div class="vowed-surface auth-layout">
      <img class="auth-photo" src="/images/vowed/venue.webp" alt="" />
      <a class="home-link" routerLink="/"><app-icon name="back" />Back to Vowed website</a>

      <main class="auth-card" aria-labelledby="auth-title">
        <div class="auth-head">
          <a class="vowed-wordmark" routerLink="/">Vowed</a>
          <span class="vw-eyebrow">by Dua Dara</span>
          <svg
            class="flourish"
            aria-hidden="true"
            width="120"
            height="12"
            viewBox="0 0 140 14"
            fill="none"
            stroke="#C7A66D"
            stroke-width="1"
          >
            <path d="M0 7h56M84 7h56" />
            <path d="M70 1l6 6-6 6-6-6z" />
          </svg>
        </div>
        <ng-content />
      </main>
    </div>
  `,
  styleUrl: './auth-layout.component.scss',
})
export class AuthLayoutComponent {}
