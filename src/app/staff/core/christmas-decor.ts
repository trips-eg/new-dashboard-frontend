import { ChangeDetectionStrategy, Component } from '@angular/core';
import { TranslateModule } from '@ngx-translate/core';

/**
 * The Christmas and New Year season: 1 December to 8 January, the same days the customer app shows its Christmas
 * bar. Outside it the decoration draws nothing, so nobody has to take it down.
 */
export function isChristmasSeason(date: Date): boolean {
  const month = date.getMonth(); // 0 = January, 11 = December
  return month === 11 || (month === 0 && date.getDate() <= 8);
}

/**
 * Christmas and New Year decoration of the dashboard (3 Dec 2026): a string of lights with a greeting above every
 * page, and light snow that never catches a click. Only in the season; off for people who ask for less motion.
 */
@Component({
  selector: 'ts-christmas-decor',
  standalone: true,
  imports: [TranslateModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (on) {
      <div class="xmas-strip">
        <div class="lights" aria-hidden="true">
          @for (b of bulbs; track b) {
            <span [class]="'bulb c' + (b % 4)" [style.animation-delay.ms]="(b % 5) * 280"></span>
          }
        </div>
        <p class="greeting"><span aria-hidden="true">🎄</span> {{ 'XMAS.GREETING' | translate }}</p>
      </div>
      <div class="snow" aria-hidden="true">
        @for (f of flakes; track f.i) {
          <span
            class="flake"
            [style.left.%]="f.left"
            [style.font-size.px]="f.size"
            [style.animation-duration.s]="f.fall"
            [style.animation-delay.s]="f.delay"
            >❄</span
          >
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .xmas-strip {
      position: relative;
      margin-bottom: 12px;
      border-radius: 10px;
      background: linear-gradient(90deg, #7f1d1d, #b91c1c 30%, #b91c1c 70%, #7f1d1d);
      color: #fff;
      padding: 14px 12px 7px;
      overflow: hidden;
    }
    .lights {
      position: absolute;
      inset: 0 0 auto 0;
      height: 12px;
      display: flex;
      justify-content: space-around;
      border-top: 2px solid #14532d;
    }
    .bulb {
      width: 7px;
      height: 10px;
      margin-top: 1px;
      border-radius: 50% 50% 50% 50% / 40% 40% 60% 60%;
      animation: twinkle 1.4s ease-in-out infinite alternate;
    }
    .bulb:nth-child(n + 15) { display: none; }
    .c0 { background: #fde047; box-shadow: 0 2px 7px #fde047; }
    .c1 { background: #4ade80; box-shadow: 0 2px 7px #4ade80; }
    .c2 { background: #fff; box-shadow: 0 2px 7px #fff; }
    .c3 { background: #60a5fa; box-shadow: 0 2px 7px #60a5fa; }
    .greeting {
      margin: 0;
      text-align: center;
      font-size: 0.9rem;
      font-weight: 600;
    }
    .snow {
      position: fixed;
      inset: 0;
      pointer-events: none;
      overflow: hidden;
      z-index: 900;
    }
    .flake {
      position: absolute;
      top: -24px;
      color: #93c5fd; /* light blue: white does not show on the cream pages */
      opacity: 0.75;
      text-shadow: 0 0 2px rgba(30, 58, 138, 0.35);
      animation-name: fall;
      animation-timing-function: linear;
      animation-iteration-count: infinite;
    }
    @keyframes fall {
      0% { transform: translate(0, -24px) rotate(0deg); }
      50% { transform: translate(18px, 50vh) rotate(180deg); }
      100% { transform: translate(-6px, 104vh) rotate(360deg); }
    }
    @keyframes twinkle {
      from { opacity: 1; }
      to { opacity: 0.35; }
    }
    @media (min-width: 768px) {
      .bulb:nth-child(n + 15) { display: block; }
    }
    @media (max-width: 767px) {
      .flake:nth-child(n + 7) { display: none; }
    }
    @media (prefers-reduced-motion: reduce) {
      .snow { display: none; }
      .bulb { animation: none; }
    }
  `,
})
export class ChristmasDecorComponent {
  readonly on = isChristmasSeason(new Date());

  readonly bulbs = Array.from({ length: 30 }, (_, i) => i);

  /** A few flakes, at fixed places, so the work underneath stays easy to read. */
  readonly flakes = Array.from({ length: 12 }, (_, i) => ({
    i,
    left: (i * 37 + 7) % 100,
    size: 10 + ((i * 7) % 3) * 4,
    fall: 11 + ((i * 5) % 7) * 1.8,
    delay: -((i * 13) % 17),
  }));
}
