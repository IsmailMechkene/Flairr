import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { UserService } from '../../core/services/user.service';
import { getSupabase } from '../../core/supabase/supabase.client';
import { AuthBrand } from '../auth-shared/auth-brand';
import { Icon } from '../../shared/ui/icon';

type View = 'signin' | 'forgot' | 'sent';

@Component({
  selector: 'app-signin',
  standalone: true,
  imports: [FormsModule, RouterLink, AuthBrand, Icon],
  templateUrl: './signin.html',
  styleUrls: ['../auth-shared/auth.css', './signin.css']
})
export class Signin implements OnInit {
  private auth = inject(AuthService);
  private userService = inject(UserService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);

  view: View = 'signin';
  email = '';
  password = '';
  showPassword = false;
  loading = false;
  errorMessage = '';
  /** Shown after logging out, or after a password reset. */
  notice = '';

  ngOnInit() {
    const q = this.route.snapshot.queryParamMap;
    if (q.get('bye')) this.notice = 'You’re logged out. See you soon!';
    if (q.get('reset')) this.notice = 'Password updated. Sign in with your new password.';
    if (q.get('email')) this.email = q.get('email')!;
  }

  async onSubmit(f: NgForm): Promise<void> {
    this.errorMessage = '';
    this.notice = '';
    if (f.invalid || this.loading) return;

    this.loading = true;
    try {
      const res: any = await this.auth.login(this.email.trim(), this.password);

      if (res?.error) {
        const msg: string = res.error.message ?? '';
        this.errorMessage = /not confirmed/i.test(msg)
          ? 'Confirm your email first: we sent you a link when you signed up.'
          : /invalid login credentials/i.test(msg)
            ? 'That email and password don’t match. Try again, or reset your password.'
            : msg || 'Sign-in failed. Try again.';
        return;
      }

      const uid = res?.data?.user?.id ?? this.auth.getUserId();
      if (!uid) {
        this.errorMessage = 'Confirm your email first: we sent you a link when you signed up.';
        return;
      }

      await this.userService.loadUserById(uid);
      const redirectTo = this.route.snapshot.queryParamMap.get('redirectTo') || '/';
      this.router.navigateByUrl(redirectTo.startsWith('/') ? redirectTo : '/');
    } catch (err: any) {
      console.error('login error', err);
      this.errorMessage = /fetch|network/i.test(err?.message ?? '')
        ? 'Can’t reach Flairr. Check your connection.'
        : 'Sign-in failed. Try again.';
    } finally {
      this.loading = false;
    }
  }

  showForgot() {
    this.view = 'forgot';
    this.errorMessage = '';
    this.notice = '';
  }

  backToSignin() {
    this.view = 'signin';
    this.errorMessage = '';
  }

  /** Emails a reset link; it comes back through /auth/callback to /reset-password. */
  async sendReset(f: NgForm) {
    this.errorMessage = '';
    if (f.invalid || this.loading) return;

    this.loading = true;
    try {
      const { error } = await getSupabase().auth.resetPasswordForEmail(this.email.trim(), {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`
      });
      if (error) throw error;
      this.view = 'sent';
    } catch (err: any) {
      console.error('reset error', err);
      this.errorMessage = /rate limit/i.test(err?.message ?? '')
        ? 'Too many attempts. Wait a minute, then try again.'
        : 'We couldn’t send the email. Check the address and try again.';
    } finally {
      this.loading = false;
    }
  }
}
