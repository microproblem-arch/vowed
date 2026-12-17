import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon.component';
import { injectPublicText } from './public-text';

@Component({
  imports: [IconComponent, RouterLink],
  template: `
    <section class="vw-pane card">
      <span class="well"><app-icon name="info" [size]="26" /></span>
      <h1>{{ text().notFound.title }}</h1>
      <p>{{ text().notFound.body }}</p>
      <a class="vw-btn vw-btn--primary vw-btn--lg" routerLink="/">{{ text().notFound.home }}</a>
    </section>
  `,
  styles: `
    :host {
      display: flex;
      justify-content: center;
      padding: clamp(3rem, 10vw, 7rem) var(--page-gutter);
    }

    .card {
      align-items: center;
      display: flex;
      flex-direction: column;
      gap: 14px;
      max-inline-size: 480px;
      padding: 36px 28px;
      text-align: center;
    }

    .well {
      align-items: center;
      background: var(--v-secondary);
      border-radius: 32px;
      color: var(--v-primary);
      display: flex;
      height: 64px;
      justify-content: center;
      width: 64px;
    }

    h1 {
      font-family: var(--v-font-serif);
      font-size: clamp(2.25rem, 6vw, 3rem);
      font-weight: 500;
      line-height: 1.05;
      margin: 0;
    }

    p {
      color: var(--v-text-muted);
      line-height: 1.55;
      margin: 0 0 8px;
    }
  `,
})
export class NotFoundComponent {
  protected readonly text = injectPublicText();
}
