import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { GuestSessionService } from '../guest-session.service';

/**
 * Decorative frame drawn over the camera view for each preset (names, date, monogram).
 * Laid out for a 390 x 640 capture area; the parent scales it to the real viewport.
 *
 * NOTE: this layer is DOM, so it is not part of the captured pixels. To bake it into the saved
 * photo, re-draw the same layout on the capture canvas (see CameraPage.capture) or render it
 * server-side. Agree with the couple which presets add text before launch.
 */
@Component({
  selector: 'app-preset-overlay',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  template: ` @switch (preset()) {
    @case (1) {
      <div
        style="position: absolute; left: 0; right: 0; bottom: 0; height: 46%; background: linear-gradient(0deg, rgba(20,20,18,.62), rgba(20,20,18,0))"
      ></div>
      <div
        style="position: absolute; left: 0; right: 0; top: 0; height: 22%; background: linear-gradient(180deg, rgba(20,20,18,.35), rgba(20,20,18,0))"
      ></div>
      <div
        style="position: absolute; inset: 16px; border: 1.5px solid rgba(247,243,233,.92); border-radius: 24px"
      ></div>
      <div
        style="position: absolute; left: 0; right: 0; top: 26px; display: flex; justify-content: center"
      >
        <div
          style="padding: 0 14px; font-family: 'Cormorant Garamond', serif; font-style: italic; font-size: 40px; line-height: 1; color: #F7F3E9; text-shadow: 0 1px 10px rgba(0,0,0,.35)"
        >
          {{ i1() }}<span style="font-size: 22px; color: #E6CF9F; padding: 0 4px">&amp;</span
          >{{ i2() }}
        </div>
      </div>
      <div
        style="position: absolute; left: 0; right: 0; bottom: 42px; text-align: center; color: #F7F3E9; text-shadow: 0 1px 10px rgba(0,0,0,.35)"
      >
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 10px; font-weight: 600; letter-spacing: .34em"
        >
          WALIMATULURUS
        </div>
        <div style="font-family: 'Pinyon Script', cursive; font-size: 46px; line-height: 1.15">
          {{ names() }}
        </div>
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 12px; letter-spacing: .2em"
        >
          {{ dateLong() }}
        </div>
      </div>
    }
    @case (2) {
      <div
        style="position: absolute; inset: 0; background: radial-gradient(ellipse 39% 33% at 50% 50%, rgba(239,230,211,0) 98.5%, #EFE6D3 100%)"
      ></div>
      <div
        style="position: absolute; inset: 0; background-image: radial-gradient(circle at 2px 2px, rgba(184,156,102,.16) 1.2px, transparent 1.6px); background-size: 9px 9px; -webkit-mask-image: radial-gradient(ellipse 41% 35% at 50% 50%, transparent 98%, #000 100%); mask-image: radial-gradient(ellipse 41% 35% at 50% 50%, transparent 98%, #000 100%)"
      ></div>
      <div
        style="position: absolute; left: 11%; top: 17%; width: 78%; height: 66%; border-radius: 50%; border: 3px double #B89C66; box-sizing: border-box"
      ></div>
      <div
        style="position: absolute; left: calc(11% - 9px); top: calc(17% - 9px); width: calc(78% + 18px); height: calc(66% + 18px); border-radius: 50%; border: 1.5px dotted #C9B48A; box-sizing: border-box"
      ></div>
      <svg
        aria-hidden="true"
        width="64"
        height="64"
        viewBox="0 0 64 64"
        style="position: absolute; left: 12px; top: 12px"
      >
        <path d="M4 60C4 30 30 4 60 4" stroke="#B89C66" stroke-width="1.2" fill="none"></path>
        <path
          d="M14 52c6-10 16-14 22-10M24 36c-2-8 4-14 10-12M40 22c0-8 8-12 14-8"
          stroke="#C9B48A"
          stroke-width="1"
          fill="none"
        ></path>
        <circle cx="36" cy="42" r="2.5" fill="#C9B48A"></circle>
        <circle cx="34" cy="24" r="2" fill="#C9B48A"></circle></svg
      ><svg
        aria-hidden="true"
        width="64"
        height="64"
        viewBox="0 0 64 64"
        style="position: absolute; right: 12px; top: 12px; transform: scaleX(-1)"
      >
        <path d="M4 60C4 30 30 4 60 4" stroke="#B89C66" stroke-width="1.2" fill="none"></path>
        <path
          d="M14 52c6-10 16-14 22-10M24 36c-2-8 4-14 10-12M40 22c0-8 8-12 14-8"
          stroke="#C9B48A"
          stroke-width="1"
          fill="none"
        ></path>
        <circle cx="36" cy="42" r="2.5" fill="#C9B48A"></circle>
        <circle cx="34" cy="24" r="2" fill="#C9B48A"></circle></svg
      ><svg
        aria-hidden="true"
        width="64"
        height="64"
        viewBox="0 0 64 64"
        style="position: absolute; left: 12px; bottom: 12px; transform: scaleY(-1)"
      >
        <path d="M4 60C4 30 30 4 60 4" stroke="#B89C66" stroke-width="1.2" fill="none"></path>
        <path
          d="M14 52c6-10 16-14 22-10M24 36c-2-8 4-14 10-12M40 22c0-8 8-12 14-8"
          stroke="#C9B48A"
          stroke-width="1"
          fill="none"
        ></path>
        <circle cx="36" cy="42" r="2.5" fill="#C9B48A"></circle>
        <circle cx="34" cy="24" r="2" fill="#C9B48A"></circle></svg
      ><svg
        aria-hidden="true"
        width="64"
        height="64"
        viewBox="0 0 64 64"
        style="position: absolute; right: 12px; bottom: 12px; transform: scale(-1,-1)"
      >
        <path d="M4 60C4 30 30 4 60 4" stroke="#B89C66" stroke-width="1.2" fill="none"></path>
        <path
          d="M14 52c6-10 16-14 22-10M24 36c-2-8 4-14 10-12M40 22c0-8 8-12 14-8"
          stroke="#C9B48A"
          stroke-width="1"
          fill="none"
        ></path>
        <circle cx="36" cy="42" r="2.5" fill="#C9B48A"></circle>
        <circle cx="34" cy="24" r="2" fill="#C9B48A"></circle>
      </svg>
      <div
        style="position: absolute; left: 0; right: 0; top: 30px; text-align: center; color: #4A3F2C"
      >
        <div
          style="font-family: 'Cormorant Garamond', serif; font-size: 27px; letter-spacing: .14em"
        >
          HARI BAHAGIA
        </div>
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 10px; letter-spacing: .3em; margin-top: 2px"
        >
          {{ dateLong() }}
        </div>
      </div>
      <div
        style="position: absolute; left: 0; right: 0; bottom: 26px; text-align: center; color: #4A3F2C"
      >
        <div
          style="font-family: 'Cormorant Garamond', serif; font-style: italic; font-size: 38px; line-height: 1"
        >
          {{ i1() }}<span style="color: #B89C66">|</span>{{ i2() }}
        </div>
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 9px; letter-spacing: .32em; margin-top: 4px"
        >
          {{ namesUpper() }}
        </div>
      </div>
    }
    @case (3) {
      <div
        style="position: absolute; left: 0; right: 0; top: 0; height: 50%; background: linear-gradient(180deg, rgba(10,10,10,.66), rgba(10,10,10,0))"
      ></div>
      <div
        style="position: absolute; left: 0; right: 0; bottom: 0; height: 22%; background: linear-gradient(0deg, rgba(10,10,10,.55), rgba(10,10,10,0))"
      ></div>
      <div style="position: absolute; left: 24px; top: 64px; color: #F5F1E8">
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 10px; font-weight: 600; letter-spacing: .36em; color: #E3CFA4"
        >
          THE WEDDING OF
        </div>
        <div
          style="font-family: 'Bodoni Moda', serif; font-size: 66px; line-height: .92; margin-top: 10px"
        >
          {{ bride() }}<br /><span style="font-style: italic; color: #E3CFA4">&amp;</span>
          {{ groom() }}
        </div>
      </div>
      <div
        style="position: absolute; right: 14px; top: 70px; writing-mode: vertical-rl; font-family: 'Instrument Sans', sans-serif; font-size: 9px; letter-spacing: .4em; color: rgba(245,241,232,.85)"
      >
        VOWED · EDITION Nº 01
      </div>
      <div
        style="position: absolute; left: 24px; right: 24px; bottom: 26px; display: flex; justify-content: space-between; align-items: flex-end; color: #F5F1E8; font-family: 'Instrument Sans', sans-serif; font-size: 10px; letter-spacing: .24em"
      >
        <span>ISSUE 01</span
        ><span
          style="font-family: 'Bodoni Moda', serif; font-style: italic; font-size: 16px; letter-spacing: .04em"
          >{{ dateDot() }}</span
        >
      </div>
    }
    @case (4) {
      <div
        style="position: absolute; inset: 0; background: radial-gradient(ellipse 80% 70% at 50% 50%, rgba(0,0,0,0) 55%, rgba(0,0,0,.45) 100%)"
      ></div>
      <div
        style="position: absolute; left: 0; right: 0; top: 30%; text-align: center; color: #F4F4F2; text-shadow: 0 1px 10px rgba(0,0,0,.35)"
      >
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 10px; letter-spacing: .4em"
        >
          {{ namesPlus() }}
        </div>
        <div
          style="font-family: 'Bodoni Moda', serif; font-size: 128px; line-height: .9; font-weight: 400; margin-top: 6px"
        >
          {{ i1()
          }}<span style="font-style: italic; font-size: 96px; margin-left: -18px">{{ i2() }}</span>
        </div>
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 11px; letter-spacing: .5em; margin-top: 6px"
        >
          {{ dateSpaced() }}
        </div>
      </div>
      <div
        style="position: absolute; left: 14px; bottom: 30px; writing-mode: vertical-rl; transform: rotate(180deg); font-family: 'Cormorant Garamond', serif; font-style: italic; font-size: 12px; color: rgba(244,244,242,.8)"
      >
        dua hati, satu janji
      </div>
    }
    @case (5) {
      <div
        style="position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,90,100,.20), rgba(255,140,60,.14)); mix-blend-mode: soft-light"
      ></div>
      <div
        style="position: absolute; left: 0; right: 0; top: 0; height: 74px; background: #0B0B0A"
      ></div>
      <div
        style="position: absolute; left: 0; right: 0; bottom: 0; height: 74px; background: #0B0B0A"
      ></div>
      <div
        style="position: absolute; left: 20px; right: 20px; top: 28px; display: flex; justify-content: space-between; font-family: 'JetBrains Mono', monospace; font-size: 10px; letter-spacing: .12em; color: #D9C7A4"
      >
        <span><span style="color: #E0563B">●</span> SCENE 01 · TAKE 03</span><span>24 FPS</span>
      </div>
      <div
        style="position: absolute; left: 0; right: 0; bottom: 22px; text-align: center; font-family: 'Cormorant Garamond', serif; font-style: italic; font-size: 17px; color: #F2E6C8"
      >
        “{{ names() }} — {{ dateDot() }}”
      </div>
    }
    @case (6) {
      <div
        style="position: absolute; left: 58px; top: 92px; width: 274px; height: 334px; border: 12px solid #FBF7EE; box-sizing: border-box; box-shadow: 0 0 0 600px #5B1622"
      ></div>
      <div
        style="position: absolute; left: 52px; top: 86px; width: 286px; height: 346px; background-image: radial-gradient(circle, #5B1622 3.6px, transparent 4px); background-size: 13px 13px; background-position: -6.5px -6.5px; -webkit-mask-image: linear-gradient(#000,#000), linear-gradient(#000,#000); -webkit-mask-size: 100% 100%, calc(100% - 14px) calc(100% - 14px); -webkit-mask-position: 0 0, 7px 7px; -webkit-mask-repeat: no-repeat; -webkit-mask-composite: xor; mask-composite: exclude; mask-image: linear-gradient(#000,#000), linear-gradient(#000,#000); mask-size: 100% 100%, calc(100% - 14px) calc(100% - 14px); mask-position: 0 0, 7px 7px; mask-repeat: no-repeat"
      ></div>
      <div
        style="position: absolute; inset: 0; background: radial-gradient(ellipse 60% 40% at 20% 10%, rgba(255,255,255,.07), transparent 70%); pointer-events: none"
      ></div>
      <div
        style="position: absolute; right: 34px; top: 56px; width: 92px; height: 92px; border-radius: 50%; border: 1.5px solid rgba(243,227,201,.85); display: flex; align-items: center; justify-content: center; text-align: center; font-family: 'Instrument Sans', sans-serif; font-size: 8px; letter-spacing: .2em; line-height: 1.6; color: #F3E3C9; transform: rotate(-12deg)"
      >
        WALIMATULURUS<br /><span
          style="font-family: 'Cormorant Garamond', serif; font-size: 18px; letter-spacing: .05em"
          >{{ year() }}</span
        ><br />{{ placeUpper() }}
      </div>
      <svg
        aria-hidden="true"
        width="120"
        height="30"
        viewBox="0 0 120 30"
        style="position: absolute; right: 8px; top: 136px; transform: rotate(-12deg)"
      >
        <path
          d="M0 8c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0M0 18c10-6 20 6 30 0s20 6 30 0 20 6 30 0 20 6 30 0"
          stroke="rgba(243,227,201,.7)"
          stroke-width="1.2"
          fill="none"
        ></path>
      </svg>
      <div
        style="position: absolute; left: 0; right: 0; bottom: 70px; text-align: center; color: #F3E3C9"
      >
        <div style="font-family: 'Pinyon Script', cursive; font-size: 40px; line-height: 1">
          with love,
        </div>
        <div
          style="font-family: 'Instrument Sans', sans-serif; font-size: 10px; letter-spacing: .28em; margin-top: 8px"
        >
          {{ namesUpper() }} · {{ dateDot() }}
        </div>
      </div>
    }
    @case (7) {
      <div
        style="position: absolute; inset: 0; background: radial-gradient(circle at 92% 6%, rgba(255,176,86,.65), rgba(255,140,60,.18) 34%, transparent 60%); mix-blend-mode: screen"
      ></div>
      <div
        style="position: absolute; inset: 0; background: linear-gradient(200deg, rgba(255,120,40,.0) 50%, rgba(120,40,10,.35)); mix-blend-mode: multiply"
      ></div>
      <div
        style="position: absolute; inset: 0; background: radial-gradient(ellipse 85% 75% at 50% 50%, transparent 60%, rgba(60,20,5,.35) 100%)"
      ></div>
      <div
        style="position: absolute; left: 22px; bottom: 28px; font-family: 'Pinyon Script', cursive; font-size: 38px; color: #FFF1DC; text-shadow: 0 1px 10px rgba(0,0,0,.35)"
      >
        {{ names() }}
      </div>
      <div
        style="position: absolute; right: 22px; bottom: 36px; font-family: 'JetBrains Mono', monospace; font-size: 15px; letter-spacing: .08em; color: #FF9A3C; text-shadow: 0 0 6px rgba(255,120,30,.8)"
      >
        {{ dateShort() }}
      </div>
    }
  }`,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      width: 390px;
      height: 640px;
      transform-origin: top left;
    }
  `,
})
export class PresetOverlayComponent {
  private readonly s = inject(GuestSessionService);
  readonly preset = input.required<number>();

  protected readonly bride = this.s.bride;
  protected readonly groom = this.s.groom;
  protected readonly names = this.s.coupleNames;
  protected readonly namesUpper = computed(() => `${this.bride()} & ${this.groom()}`.toUpperCase());
  protected readonly namesPlus = computed(() => `${this.bride()} + ${this.groom()}`.toUpperCase());
  protected readonly i1 = computed(() => this.bride().charAt(0).toUpperCase());
  protected readonly i2 = computed(() => this.groom().charAt(0).toUpperCase());
  protected readonly placeUpper = computed(() => (this.s.event()?.city ?? '').toUpperCase());

  private readonly parts = computed(() => {
    const d = this.s.date();
    return {
      dd: String(d.getDate()).padStart(2, '0'),
      mm: String(d.getMonth() + 1).padStart(2, '0'),
      yyyy: String(d.getFullYear()),
    };
  });
  protected readonly year = computed(() => this.parts().yyyy);
  protected readonly dateLong = computed(
    () => `${this.parts().dd} · ${this.parts().mm} · ${this.parts().yyyy}`,
  );
  protected readonly dateDot = computed(
    () => `${this.parts().dd}.${this.parts().mm}.${this.parts().yyyy}`,
  );
  protected readonly dateSpaced = computed(
    () => `${this.parts().dd} . ${this.parts().mm} . ${this.parts().yyyy}`,
  );
  protected readonly dateShort = computed(
    () => `${this.parts().dd} ${this.parts().mm} '${this.parts().yyyy.slice(2)}`,
  );
}
