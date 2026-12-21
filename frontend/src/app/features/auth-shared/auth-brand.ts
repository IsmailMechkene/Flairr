import { ChangeDetectionStrategy, Component } from '@angular/core';
import { Icon } from '../../shared/ui/icon';

/** The left half of the sign-in / sign-up pages: what Flairr is, at a glance. */
@Component({
  selector: 'app-auth-brand',
  standalone: true,
  imports: [Icon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="brand">
      <div class="glow g1"></div>
      <div class="glow g2"></div>

      <span class="logo">Flairr.</span>

      <div class="pitch">
        <p class="kicker">Create · Learn · Evolve</p>
        <h1>Your passion deserves a journey.</h1>
        <ul>
          <li><span><f-icon name="route" [size]="18" /></span> Turn your progress into journeys people can follow</li>
          <li><span><f-icon name="spaces" [size]="18" /></span> Join spaces built around what you love</li>
          <li><span><f-icon name="message" [size]="18" /></span> Share, comment and message your people</li>
        </ul>
      </div>

      <!-- A sample post, drawn in CSS: shows the product without a screenshot. -->
      <div class="mock" aria-hidden="true">
        <div class="mock-card">
          <div class="mock-head">
            <span class="mock-avatar">A</span>
            <div><strong>Amira</strong><small>2h · Learning to paint</small></div>
          </div>
          <p>Day 42: finally got the light right on this one. <b>#watercolor</b></p>
          <div class="mock-img"></div>
          <div class="mock-foot"><span><f-icon name="heart" [size]="14" [filled]="true" /> 128</span><span><f-icon name="comment" [size]="14" /> 24</span></div>
        </div>
        <div class="mock-pill"><f-icon name="user-plus" [size]="14" /> Sami started following you</div>
      </div>
    </aside>
  `,
  styles: [
    `
      :host { display: contents; }
      .brand {
        position: relative;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: var(--sp-7);
        padding: var(--sp-7) var(--sp-8);
        overflow: hidden;
        color: #f2f6e6;
        background: linear-gradient(155deg, #2f3e2b 0%, var(--forest) 45%, #4f7a50 100%);
      }
      .glow { position: absolute; border-radius: 50%; filter: blur(60px); opacity: 0.55; pointer-events: none; }
      .g1 { width: 380px; height: 380px; top: -120px; right: -100px; background: var(--leaf); }
      .g2 { width: 300px; height: 300px; bottom: -120px; left: -80px; background: var(--sage); opacity: 0.35; }
      .logo { position: relative; font-family: var(--font-logo); font-size: 2.2rem; line-height: 1; }
      .pitch { position: relative; max-width: 460px; }
      .kicker { color: var(--sage); font-size: var(--text-small); font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
      h1 {
        margin: var(--sp-3) 0 var(--sp-6);
        font-stretch: var(--heading-stretch);
        font-size: clamp(2.2rem, 3.4vw, 3.2rem);
        font-weight: 800;
        line-height: 1.02;
        letter-spacing: -0.02em;
      }
      ul { display: flex; flex-direction: column; gap: var(--sp-3); list-style: none; }
      li { display: flex; align-items: center; gap: var(--sp-3); color: rgba(242, 246, 230, 0.88); line-height: 1.35; }
      li span {
        display: grid; place-items: center; flex-shrink: 0;
        width: 36px; height: 36px; border-radius: 11px;
        background: rgba(255, 255, 255, 0.1); color: var(--sage);
      }
      .mock { position: relative; align-self: flex-end; width: min(340px, 100%); }
      .mock-card {
        padding: var(--sp-4);
        border-radius: var(--radius-panel);
        background: #fff;
        color: var(--ink);
        box-shadow: 0 24px 60px rgba(0, 0, 0, 0.3);
        transform: rotate(2.5deg);
        animation: bob 6s ease-in-out infinite;
      }
      .mock-head { display: flex; align-items: center; gap: 10px; }
      .mock-head div { display: flex; flex-direction: column; line-height: 1.2; }
      .mock-head small { color: var(--muted); font-size: 0.72rem; }
      .mock-avatar {
        display: grid; place-items: center; width: 36px; height: 36px; border-radius: 50%;
        background: linear-gradient(135deg, #e9a46b, #d46a6a); color: #fff; font-weight: 800;
      }
      .mock-card p { margin: 10px 0; font-size: 0.88rem; }
      .mock-card b { color: var(--leaf-ink); }
      .mock-img { height: 110px; border-radius: 12px; background: linear-gradient(135deg, #f3d9a4, #e9a46b 40%, #7fb0c9); }
      .mock-foot span { display: inline-flex; align-items: center; gap: 4px; }
      .mock-foot span:first-child { color: #d9534f; }
      .mock-foot { display: flex; gap: var(--sp-4); margin-top: 10px; color: var(--muted); font-size: 0.8rem; font-weight: 650; }
      .mock-pill {
        position: absolute; left: -36px; bottom: -14px;
        display: inline-flex; align-items: center; gap: 6px;
        padding: 8px 14px; border-radius: var(--radius-pill);
        background: var(--sage-soft); color: var(--leaf-strong);
        font-size: 0.78rem; font-weight: 700; box-shadow: var(--shadow-lg);
        animation: bob 6s ease-in-out -3s infinite;
      }
      @keyframes bob { 50% { translate: 0 -8px; } }
      @media (max-height: 760px) { .mock { display: none; } }
    `
  ]
})
export class AuthBrand {}
