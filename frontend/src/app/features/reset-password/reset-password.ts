import { Component, OnInit, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { getSupabase } from '../../core/supabase/supabase.client';
import { AuthBrand } from '../auth-shared/auth-brand';
import { Icon } from '../../shared/ui/icon';
import { ToastService } from '../../shared/ui/toast';

/**
 * Where the password-reset email lands (via /auth/callback, which turns the
 * link into a session). Sets the new password, then opens the app.
 */
@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [FormsModule, RouterLink, AuthBrand, Icon],
  templateUrl: './reset-password.html',
  styleUrls: ['../auth-shared/auth.css']
})
export class ResetPassword implements OnInit {
  private router = inject(Router);
  private toast = inject(ToastService);

  checking = true;
  hasSession = false;
  password = '';
  confirm = '';
  show = false;
  saving = false;
  errorMessage = '';

  async ngOnInit() {
    const { data } = await getSupabase().auth.getSession();
    this.hasSession = !!data.session;
    this.checking = false;
  }

  get mismatch(): boolean {
    return !!this.confirm && this.password !== this.confirm;
  }

  async save(f: NgForm) {
    this.errorMessage = '';
    if (f.invalid || this.mismatch || this.saving) return;

    this.saving = true;
    const { error } = await getSupabase().auth.updateUser({ password: this.password });
    this.saving = false;

    if (error) {
      this.errorMessage = /different from the old/i.test(error.message)
        ? 'Choose a password you haven’t used before.'
        : 'Your password couldn’t be updated. Try again.';
      return;
    }

    this.toast.success('Password updated. Welcome back!');
    this.router.navigateByUrl('/');
  }
}
