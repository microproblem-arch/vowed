import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  imports: [RouterLink],
  template: `
    <section class="vowed-container">
      <h1>Page not found</h1>
      <p>Check the address or return to the Vowed homepage.</p>
      <a class="vowed-button" routerLink="/">Back to home</a>
    </section>
  `,
  styles: `
    section {
      padding-block: clamp(4rem, 12vw, 9rem);
    }

    h1 {
      font: 400 clamp(2.75rem, 6vw, 5rem) / 1 var(--font-display);
      margin: 0;
    }

    p {
      margin-block: var(--space-4) var(--space-8);
    }
  `,
})
export class NotFoundComponent {}
