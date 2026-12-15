import { Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

@Component({
  template: `
    <section aria-labelledby="portal-page-title">
      <h1 id="portal-page-title">{{ title }}</h1>
      <div class="preview-panel">
        <h2>Layout preview</h2>
        <p>{{ description }}</p>
      </div>
    </section>
  `,
  styles: `
    h1 {
      color: var(--vowed-olive);
      font-family: var(--portal-heading-font, var(--font-body));
      font-size: clamp(2rem, 5vw, 4rem);
      font-weight: 400;
      letter-spacing: -0.055em;
      line-height: 1.06;
      margin: 0 0 var(--space-8);
    }

    .preview-panel {
      background: white;
      border: 1px solid var(--vowed-rule);
      max-inline-size: 43rem;
      padding: clamp(1.25rem, 4vw, 2.5rem);
    }

    h2 {
      color: var(--vowed-olive);
      font-size: 1rem;
      font-weight: 600;
      margin: 0 0 var(--space-2);
    }

    p {
      color: var(--vowed-muted);
      line-height: 1.65;
      margin: 0;
    }
  `,
})
export class PortalPageComponent {
  private readonly route = inject(ActivatedRoute).snapshot;

  protected readonly title = this.route.title;
  protected readonly description = this.route.data['description'];
}
