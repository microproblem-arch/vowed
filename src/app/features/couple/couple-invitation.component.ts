import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { EventLanguage, WeddingTheme, eventDate } from '../../core/models/wedding-event.model';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { formatEventDate } from '../guest/guest-text';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { SELECTED_EVENT } from './couple-sample';

type Decoration = 'arch' | 'plain';
type CopyState = 'idle' | 'copied' | 'failed';

const THEMES: { value: WeddingTheme; name: string }[] = [
  { value: 'glasshouse', name: 'Glasshouse' },
  { value: 'rose', name: 'Rose' },
  { value: 'ivory', name: 'Ivory' },
];

const CALL_TO_ACTION: Record<EventLanguage, string> = {
  ms: 'Buka jemputan',
  en: 'Open invitation',
};

/**
 * Invitation editor with a live mobile preview. Edits stay in this page until saving exists,
 * so Save and Publish are disabled.
 */
@Component({
  selector: 'app-couple-invitation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SampleBadgeComponent],
  templateUrl: './couple-invitation.component.html',
  styleUrl: './couple-invitation.component.scss',
  styles: [COUPLE_PAGE_STYLES],
})
export class CoupleInvitationComponent {
  private readonly origin = inject(DOCUMENT).location.origin;

  protected readonly event = SELECTED_EVENT.event;
  protected readonly date = eventDate(this.event);
  protected readonly themes = THEMES;
  protected readonly inviteLink = `${this.origin}/e/${this.event.slug}`;

  protected readonly theme = signal<WeddingTheme>(this.event.theme);
  protected readonly bride = signal(this.event.bride);
  protected readonly groom = signal(this.event.groom);
  protected readonly heading = signal('Walimatulurus');
  protected readonly welcome = signal(this.event.welcomeMessage);
  protected readonly decoration = signal<Decoration>('arch');
  protected readonly language = signal<EventLanguage>(this.event.language);
  protected readonly copyState = signal<CopyState>('idle');

  protected readonly themeName = computed(
    () => THEMES.find((theme) => theme.value === this.theme())?.name ?? '',
  );
  protected readonly callToAction = computed(() => CALL_TO_ACTION[this.language()]);
  protected readonly previewDate = computed(() => formatEventDate(this.date, this.language()));

  protected read(event: Event): string {
    return (event.target as HTMLInputElement | HTMLTextAreaElement).value;
  }

  protected async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.inviteLink);
      this.copyState.set('copied');
    } catch {
      this.copyState.set('failed');
    }
  }
}
