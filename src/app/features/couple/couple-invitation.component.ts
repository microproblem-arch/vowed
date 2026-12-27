import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import {
  WEDDING_THEME_NAMES,
  eventDate,
  type EventLanguage,
} from '../../core/models/wedding-event.model';
import { formatEventDate } from '../guest/guest-text';
import { SettingsService } from '../settings/settings.service';
import {
  COUPLE_EVENT_ERROR_MESSAGES,
  CoupleEventService,
  type CoupleEvent,
  type CoupleEventError,
  type EventSetup,
} from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { detailSteps, isEditable, sameValues } from './event-setup';
import { QrCodeComponent } from './qr-code.component';

type Design = Pick<EventSetup, 'heading' | 'welcomeMessage' | 'theme' | 'decoration' | 'language'>;

const NO_DESIGN: Design = {
  heading: '',
  welcomeMessage: '',
  theme: null,
  decoration: 'arch',
  language: 'ms',
};

const CALL_TO_ACTION: Record<EventLanguage, string> = {
  ms: 'Sertai & kongsi kenangan',
  en: 'Join & share memories',
};

/** The invitation's wording and look, with a live preview, publishing and sharing. */
@Component({
  selector: 'app-couple-invitation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, FormsModule, QrCodeComponent, RouterLink],
  templateUrl: './couple-invitation.component.html',
  styleUrl: './couple-invitation.component.scss',
  styles: [COUPLE_PAGE_STYLES],
})
export class CoupleInvitationComponent {
  private readonly service = inject(CoupleEventService);
  private readonly settings = inject(SettingsService);
  private readonly origin = inject(DOCUMENT).location.origin;
  protected readonly store = inject(CoupleEventStore);

  // Compared by value, so reloading the same event keeps what the couple is typing.
  private readonly stored = computed(() => toDesign(this.store.selected()), { equal: sameValues });
  protected readonly draft = linkedSignal<Design>(() => this.stored());
  protected readonly dirty = computed(() => !sameValues(this.draft(), this.stored()));
  protected readonly busy = signal(false);
  protected readonly saved = signal(false);
  protected readonly confirming = signal(false);
  protected readonly missingWelcome = signal(false);
  protected readonly error = signal<CoupleEventError | null>(null);
  protected readonly copyState = signal<'idle' | 'copied' | 'failed'>('idle');
  protected readonly canShare = typeof navigator.share === 'function';

  protected readonly messages = COUPLE_EVENT_ERROR_MESSAGES;
  protected readonly themeNames = WEDDING_THEME_NAMES;
  protected readonly callToAction = CALL_TO_ACTION;
  protected readonly editable = isEditable;

  /** Only a published event that is still running has a link that works. */
  protected readonly link = computed(() => {
    const event = this.store.selected();
    return event?.stage === 'published' ? `${this.origin}/e/${event.slug}` : null;
  });
  protected readonly previewDate = computed(() => {
    const event = this.store.selected();
    return event
      ? formatEventDate(eventDate({ date: event.eventDate }), this.draft().language)
      : '';
  });
  /** What is still missing before publishing, counting unsaved changes on this page. */
  protected readonly missingSteps = computed(() => {
    const event = this.store.selected();
    if (!event) {
      return [];
    }
    const { theme, welcomeMessage } = this.draft();
    return detailSteps({ ...event, theme, welcomeMessage: welcomeMessage.trim() }).filter(
      (step) => !step.done,
    );
  });
  protected readonly tooLate = computed(() => {
    const event = this.store.selected();
    return !!event && event.uploadsEndOn < todayInMalaysia();
  });

  /** Whether an Admin has paused publishing. When it cannot be read, the database decides on publishing. */
  protected readonly paused = resource({
    loader: async () => {
      const result = await this.settings.isPublishingEnabled();
      return result.ok && !result.value;
    },
  });

  protected change(changes: Partial<Design>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  /** Returns whether everything on the page is stored. */
  protected async save(event: CoupleEvent): Promise<boolean> {
    this.error.set(null);
    this.missingWelcome.set(!!event.slug && !this.draft().welcomeMessage.trim());
    if (this.busy() || this.missingWelcome()) {
      return false;
    }
    if (!this.dirty()) {
      return true;
    }
    this.busy.set(true);
    const result = await this.service.save(event.id, this.draft());
    this.busy.set(false);
    if (!result.ok) {
      this.error.set(result.error);
      return false;
    }
    this.store.replace(result.value);
    this.draft.set(this.stored());
    this.saved.set(true);
    return true;
  }

  protected async publish(event: CoupleEvent): Promise<void> {
    if (!(await this.save(event))) {
      return;
    }
    this.busy.set(true);
    const result = await this.service.publish(event.id);
    if (result.ok) {
      this.confirming.set(false);
      await this.store.load();
    } else if (result.error === 'publishing-paused') {
      // An Admin paused it after this page was opened. The Publish section explains it.
      this.confirming.set(false);
      this.paused.set(true);
    } else {
      this.error.set(result.error);
    }
    this.busy.set(false);
  }

  protected async copyLink(link: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(link);
      this.copyState.set('copied');
    } catch {
      this.copyState.set('failed');
    }
  }

  protected async shareLink(link: string): Promise<void> {
    try {
      await navigator.share({ url: link });
    } catch {
      // The couple closed the share sheet. The link can still be copied.
    }
  }
}

function toDesign(event: CoupleEvent | null): Design {
  if (!event) {
    return NO_DESIGN;
  }
  const { heading, welcomeMessage, theme, decoration, language } = event;
  return { heading, welcomeMessage, theme, decoration, language };
}
