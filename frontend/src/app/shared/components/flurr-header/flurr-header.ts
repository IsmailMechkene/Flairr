import {
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  Injector,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { AuthService } from '../../../core/auth/auth.service';
import { supabase } from '../../../core/supabase/supabase.client';
import { UserService } from '../../../core/services/user.service';
import { NotificationsService } from '../../../core/services/notifications.service';
import { ThemePref, ThemeService } from '../../../core/services/theme.service';
import { Icon } from '../../ui/icon';
import { flairrDialog } from '../../ui/dialog-config';

interface SearchResult {
  kind: 'user' | 'space';
  id: string;
  name: string;
  avatar: string | null;
}

@Component({
  selector: 'app-flurr-header',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, Icon],
  templateUrl: './flurr-header.html',
  styleUrls: ['./flurr-header.css']
})
export class FlurrHeaderComponent implements OnInit {
  private host = inject(ElementRef<HTMLElement>);
  private router = inject(Router);
  private auth = inject(AuthService);
  private injector = inject(Injector);
  private userService = inject(UserService);
  private notifications = inject(NotificationsService);
  private destroyRef = inject(DestroyRef);
  readonly theme = inject(ThemeService);

  readonly themeOptions: { value: ThemePref; label: string; icon: string }[] = [
    { value: 'light', label: 'Light', icon: 'sun' },
    { value: 'dark', label: 'Dark', icon: 'moon' },
    { value: 'system', label: 'Match system', icon: 'monitor' },
  ];

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  readonly defaultAvatar = 'assets/images/default-profile-picture.png';

  readonly nav = [
    { key: 'home', label: 'Home', icon: 'home', link: '/', exact: true },
    { key: 'explore', label: 'Explore', icon: 'compass', link: '/explore', exact: false },
    { key: 'spaces', label: 'Spaces', icon: 'spaces', link: '/spaces', exact: false },
    { key: 'friends', label: 'Friends', icon: 'users', link: '/friends', exact: false },
  ];

  user = this.userService.currentUser;
  avatar = computed(() => this.user()?.avatarImg?.trim() || this.defaultAvatar);
  firstName = computed(() => (this.user()?.fullName || '').split(' ')[0] || 'You');

  unread = signal(0);
  /** Replays the badge's pop when the count goes up. */
  badgeBump = signal(false);
  unreadLabel = computed(() => (this.unread() > 9 ? '9+' : String(this.unread())));
  menuOpen = signal(false);
  createOpen = signal(false);

  // Search
  query = signal('');
  searchOpen = signal(false);
  mobileSearch = signal(false);
  searching = signal(false);
  results = signal<SearchResult[]>([]);
  highlighted = signal(0);
  users = computed(() => this.results().filter(r => r.kind === 'user'));
  spaces = computed(() => this.results().filter(r => r.kind === 'space'));

  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private searchSeq = 0;

  ngOnInit(): void {
    if (!this.userService.currentUser()) {
      const authId = this.auth.getUserId();
      const load = (id: string) =>
        this.userService.loadFromAuthUserId(id).catch(err => console.warn('Header load user error', err));
      if (authId) {
        load(authId);
      } else {
        supabase.auth
          .getSession()
          .then(({ data }: { data: any }) => {
            const sid = data.session?.user?.id;
            if (sid) load(sid);
          })
          .catch(() => {});
      }
    }

    this.watchNotifications();
  }

  /** Unread badge on the bell, kept live with a realtime subscription. */
  private async watchNotifications() {
    this.notifications.unreadCount$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(n => {
        const grew = n > this.unread();
        this.unread.set(n);
        if (grew && typeof requestAnimationFrame !== 'undefined') {
          this.badgeBump.set(false);
          requestAnimationFrame(() => this.badgeBump.set(true));
        }
      });

    try {
      await this.notifications.fetchNotifications();
      const uid = await this.notifications.getUserId();
      if (uid) this.notifications.subscribeToNotifications(uid);
    } catch (err) {
      console.warn('Header notifications error', err);
    }

    this.destroyRef.onDestroy(() => this.notifications.unsubscribeFromNotifications());
  }

  /* ================= SEARCH ================= */

  onSearchInput(value: string) {
    this.query.set(value);
    this.searchOpen.set(true);
    this.highlighted.set(0);

    if (this.searchTimer) clearTimeout(this.searchTimer);
    const q = value.trim();
    if (!q) {
      this.results.set([]);
      this.searching.set(false);
      return;
    }

    this.searching.set(true);
    this.searchTimer = setTimeout(() => this.runSearch(q), 220);
  }

  private async runSearch(q: string) {
    const seq = ++this.searchSeq;
    const pattern = `%${q.replace(/[%_]/g, '')}%`;

    const [usersRes, spacesRes] = await Promise.all([
      supabase.from('users').select('user_id, full_name, avatar_img').ilike('full_name', pattern).limit(5),
      supabase.from('spaces').select('space_id, space_name, avatar_img').ilike('space_name', pattern).limit(5)
    ]);

    // A newer search started while this one was in flight: drop these results.
    if (seq !== this.searchSeq) return;

    this.results.set([
      ...(usersRes.data ?? []).map((u: any) => ({
        kind: 'user' as const,
        id: u.user_id,
        name: u.full_name || 'Unnamed',
        avatar: u.avatar_img
      })),
      ...(spacesRes.data ?? []).map((s: any) => ({
        kind: 'space' as const,
        id: s.space_id,
        name: s.space_name || 'Untitled space',
        avatar: s.avatar_img
      }))
    ]);
    this.searching.set(false);
  }

  onSearchKeydown(e: KeyboardEvent) {
    const list = [...this.users(), ...this.spaces()];
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.highlighted.set(Math.min(list.length - 1, this.highlighted() + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.highlighted.set(Math.max(0, this.highlighted() - 1));
    } else if (e.key === 'Enter') {
      const pick = list[this.highlighted()];
      if (pick) this.go(pick);
    } else if (e.key === 'Escape') {
      this.closeSearch();
      (e.target as HTMLElement).blur();
    }
  }

  indexOf(r: SearchResult) {
    return [...this.users(), ...this.spaces()].indexOf(r);
  }

  go(r: SearchResult) {
    this.closeSearch(true);
    this.router.navigate(r.kind === 'user' ? ['/profile', r.id] : ['/spaces', r.id]);
  }

  openMobileSearch() {
    this.mobileSearch.set(true);
    this.searchOpen.set(true);
    setTimeout(() => this.searchInput?.nativeElement.focus());
  }

  closeSearch(clear = false) {
    this.searchOpen.set(false);
    this.mobileSearch.set(false);
    if (clear) {
      this.query.set('');
      this.results.set([]);
      if (this.searchInput) this.searchInput.nativeElement.value = '';
    }
  }

  /* ================= MENU ================= */

  toggleMenu(ev: Event) {
    ev.stopPropagation();
    this.createOpen.set(false);
    this.menuOpen.set(!this.menuOpen());
  }

  toggleCreate(ev: Event) {
    ev.stopPropagation();
    this.createOpen.set(!this.createOpen());
    this.menuOpen.set(false);
  }

  /** "+" menu: dialogs are loaded on first use. */
  async create(kind: 'post' | 'journey' | 'space') {
    this.createOpen.set(false);
    const [{ MatDialog }, { flairrDialog }] = await Promise.all([
      import('@angular/material/dialog'),
      import('../../ui/dialog-config')
    ]);
    const dialog = this.injector.get(MatDialog);

    if (kind === 'post') {
      const { ComposerDialog } = await import('../composer-dialog/composer-dialog');
      dialog.open(ComposerDialog, flairrDialog(600));
    } else if (kind === 'journey') {
      const { JourneyCreationCardDialog } = await import('../journey-creation-card/journey-creation-card');
      dialog.open(JourneyCreationCardDialog, flairrDialog(460));
    } else {
      const { SpaceCreationCardDialog } = await import('../space-creation-card/space-creation-card');
      dialog.open(SpaceCreationCardDialog, flairrDialog(500));
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent) {
    const target = event.target as Node;
    const root = this.host.nativeElement as HTMLElement;
    const searchWrap = root.querySelector('.search');
    const avatarWrap = root.querySelector('.account');
    const createWrap = root.querySelector('.create');
    if (createWrap && !createWrap.contains(target)) this.createOpen.set(false);

    if (searchWrap && !searchWrap.contains(target)) {
      this.searchOpen.set(false);
      this.mobileSearch.set(false);
    }
    if (avatarWrap && !avatarWrap.contains(target)) this.menuOpen.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    this.menuOpen.set(false);
    this.createOpen.set(false);
  }

  /* ================= LOGOUT ================= */

  // Material's dialog (and the CDK overlay behind it) is only needed when the
  // user logs out, so it's loaded on demand instead of with every page.
  async openLogoutDialog() {
    this.menuOpen.set(false);
    const [{ MatDialog }, { LogoutDialog }] = await Promise.all([
      import('@angular/material/dialog'),
      import('../logout-dialog/logout-dialog')
    ]);

    const dialogRef = this.injector.get(MatDialog).open(LogoutDialog, flairrDialog(400));

    dialogRef.afterClosed().subscribe(async ok => {
      if (!ok) return;
      await this.auth.logout();
      // The sign-in page says goodbye instead of looking like an error.
      this.router.navigate(['/signin'], { queryParams: { bye: 1 } });
    });
  }
}
