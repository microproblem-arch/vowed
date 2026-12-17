import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type IconName =
  | 'activity'
  | 'album'
  | 'arrow-right'
  | 'back'
  | 'calendar'
  | 'camera'
  | 'check'
  | 'close'
  | 'customers'
  | 'dashboard'
  | 'downloads'
  | 'event'
  | 'external'
  | 'eye'
  | 'eye-off'
  | 'flip'
  | 'home'
  | 'info'
  | 'list'
  | 'lock'
  | 'logout'
  | 'mail'
  | 'package'
  | 'pen'
  | 'plus'
  | 'settings'
  | 'share'
  | 'storage'
  | 'upload'
  | 'wishes';

/**
 * Decorative line icon. Give the surrounding control its accessible name.
 * The size comes from the `--icon-size` custom property (1.125rem); `size` overrides it in pixels.
 */
@Component({
  selector: 'app-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.--icon-size]': 'size() ? size() + "px" : null',
  },
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      [attr.stroke-width]="stroke()"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      @switch (name()) {
        @case ('eye') {
          <path d="M1.5 12s3.8-7.5 10.5-7.5S22.5 12 22.5 12s-3.8 7.5-10.5 7.5S1.5 12 1.5 12z" />
          <circle cx="12" cy="12" r="3" />
        }
        @case ('eye-off') {
          <path
            d="M10.6 5.1A10 10 0 0 1 12 4.5c6.7 0 10.5 7.5 10.5 7.5a17 17 0 0 1-2.6 3.6M6.4 6.4C3.4 8.3 1.5 12 1.5 12s3.8 7.5 10.5 7.5a10 10 0 0 0 5.6-1.6"
          />
          <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18" />
        }
        @case ('dashboard') {
          <rect x="3.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="3.5" width="7" height="7" rx="1.5" />
          <rect x="3.5" y="13.5" width="7" height="7" rx="1.5" />
          <rect x="13.5" y="13.5" width="7" height="7" rx="1.5" />
        }
        @case ('event') {
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M8 3v4M16 3v4M3.5 10h17" />
          <path
            d="M12 17.5s-3-1.7-3-3.6a1.6 1.6 0 0 1 3-.8 1.6 1.6 0 0 1 3 .8c0 1.9-3 3.6-3 3.6z"
          />
        }
        @case ('calendar') {
          <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
          <path d="M8 3v4M16 3v4M3.5 10h17M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" />
        }
        @case ('album') {
          <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
          <circle cx="9" cy="10" r="1.75" />
          <path d="m20.5 16-4.5-4.5L6 19.5" />
        }
        @case ('wishes') {
          <path d="M20.5 12a8 8 0 0 1-11.7 7.1L3.5 20.5l1.4-5.1A8 8 0 1 1 20.5 12z" />
          <path
            d="M12 15.2s-2.6-1.4-2.6-3.1a1.4 1.4 0 0 1 2.6-.7 1.4 1.4 0 0 1 2.6.7c0 1.7-2.6 3.1-2.6 3.1z"
          />
        }
        @case ('downloads') {
          <path d="M12 3.5v11M7.5 10l4.5 4.5 4.5-4.5M4 16.5v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        }
        @case ('upload') {
          <path d="M12 15.5v-11M7.5 9 12 4.5 16.5 9M4 16.5v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
        }
        @case ('settings') {
          <circle cx="12" cy="12" r="3" />
          <path
            d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"
          />
        }
        @case ('customers') {
          <circle cx="9" cy="8" r="3.5" />
          <path
            d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3a6.5 6.5 0 0 1 3.5 5.7"
          />
        }
        @case ('storage') {
          <ellipse cx="12" cy="5.5" rx="8" ry="3" />
          <path d="M4 5.5v13c0 1.7 3.6 3 8 3s8-1.3 8-3v-13M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3" />
        }
        @case ('package') {
          <path
            d="M20.5 16V8a2 2 0 0 0-1-1.7l-6.5-3.8a2 2 0 0 0-2 0L4.5 6.3a2 2 0 0 0-1 1.7v8a2 2 0 0 0 1 1.7l6.5 3.8a2 2 0 0 0 2 0l6.5-3.8a2 2 0 0 0 1-1.7z"
          />
          <path d="M3.8 7.2 12 12l8.2-4.8M12 21.5V12" />
        }
        @case ('logout') {
          <path
            d="M9.5 20.5H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2h3.5M15.5 16.5 20 12l-4.5-4.5M20 12H9.5"
          />
        }
        @case ('share') {
          <circle cx="9" cy="8" r="3.5" />
          <path d="M2.5 20a6.5 6.5 0 0 1 13 0M19 8v6M16 11h6" />
        }
        @case ('info') {
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 16v-4.5M12 8h.01" />
        }
        @case ('list') {
          <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
          <path d="m8 12 2.5 2.5L16 9" />
        }
        @case ('check') {
          <path d="m5 12.5 4.5 4.5L19 7.5" />
        }
        @case ('arrow-right') {
          <path d="M4.5 12h15M13.5 6l6 6-6 6" />
        }
        @case ('back') {
          <path d="m15 18-6-6 6-6" />
        }
        @case ('external') {
          <path d="M7 17 17 7M8.5 7H17v8.5" />
        }
        @case ('activity') {
          <path d="M21 12h-4l-3 8-4-16-3 8H3" />
        }
        @case ('camera') {
          <path
            d="M21.5 18.5a2 2 0 0 1-2 2h-15a2 2 0 0 1-2-2v-10a2 2 0 0 1 2-2H8l2-3h4l2 3h3.5a2 2 0 0 1 2 2z"
          />
          <circle cx="12" cy="13" r="3.75" />
        }
        @case ('close') {
          <path d="M18 6 6 18M6 6l12 12" />
        }
        @case ('flip') {
          <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5" />
          <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5" />
        }
        @case ('home') {
          <path d="M3.5 11 12 4l8.5 7v8.5a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z" />
        }
        @case ('lock') {
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        }
        @case ('mail') {
          <rect x="3.5" y="5" width="17" height="14" rx="2" />
          <path d="m4 7 8 6 8-6" />
        }
        @case ('pen') {
          <path d="M12 20h8.5M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
        }
        @case ('plus') {
          <path d="M12 5v14M5 12h14" />
        }
      }
    </svg>
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      block-size: var(--icon-size, 1.125rem);
      inline-size: var(--icon-size, 1.125rem);
    }

    svg {
      block-size: 100%;
      inline-size: 100%;
    }
  `,
})
export class IconComponent {
  readonly name = input.required<IconName>();
  /** Size in pixels. Leave unset to follow `--icon-size`. */
  readonly size = input<number>();
  readonly stroke = input(1.75);
}
