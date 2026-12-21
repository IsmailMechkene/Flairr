import { CommonModule } from '@angular/common';
import { Component, Inject, OnInit, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { getSupabase } from '../../core/supabase/supabase.client';
import { UserService } from '../../core/services/user.service';

@Component({
  selector: 'app-auth-callback',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="auth-callback">
      <span class="logo">Flairr.</span>
      <span class="spin" aria-hidden="true"></span>
      <p>{{ message }}</p>
    </div>
  `,
  styles: [`
    .auth-callback {
      min-height: 100dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: var(--sp-4);
      padding: var(--sp-6);
      text-align: center;
      color: var(--muted);
      background: var(--paper);
    }
    .logo { font-family: var(--font-logo); font-size: 2.6rem; color: var(--forest); }
    .spin {
      width: 28px; height: 28px; border-radius: 50%;
      border: 3px solid var(--line); border-top-color: var(--leaf);
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
  `]
})
export class AuthCallbackComponent implements OnInit {
  message = 'Signing you in…';

  constructor(
    @Inject(PLATFORM_ID) private platformId: object,
    private router: Router,
    private route: ActivatedRoute,
    private userService: UserService
  ) {}

  async ngOnInit(): Promise<void> {
    if (!isPlatformBrowser(this.platformId)) {
      return;
    }

    const supabase = getSupabase();

    try {
      const code = this.route.snapshot.queryParamMap.get('code');

      if (code && typeof supabase.auth.exchangeCodeForSession === 'function') {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          throw error;
        }
      }

      const { data } = await supabase.auth.getSession();
      const session = data.session;

      if (!session?.user?.id) {
        this.message = 'Confirmation finished, but no session was created. Please sign in.';
        await this.router.navigate(['/signin']);
        return;
      }

      await this.userService.loadUserById(session.user.id);
      // e.g. ?next=/reset-password from the password-reset email. Same-site paths only.
      const next = this.route.snapshot.queryParamMap.get('next');
      await this.router.navigateByUrl(next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } catch (err) {
      console.error('Auth callback failed:', err);
      this.message = 'We could not complete sign-in. Please try again.';
      await this.router.navigate(['/signin']);
    }
  }
}
