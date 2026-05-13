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
      <h2>Finishing sign-in...</h2>
      <p>{{ message }}</p>
    </div>
  `,
  styles: [`
    .auth-callback {
      min-height: 60vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      text-align: center;
      padding: 24px;
    }
  `]
})
export class AuthCallbackComponent implements OnInit {
  message = 'Please wait while we confirm your account.';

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
      await this.router.navigateByUrl('/');
    } catch (err) {
      console.error('Auth callback failed:', err);
      this.message = 'We could not complete sign-in. Please try again.';
      await this.router.navigate(['/signin']);
    }
  }
}
