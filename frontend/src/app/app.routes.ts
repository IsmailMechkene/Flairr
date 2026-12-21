import { Routes } from '@angular/router';
import { DefaultLayout } from './layouts/default-layout/default-layout';
import { SimpleLayout } from './layouts/simple-layout/simple-layout';
import { AuthGuard } from './core/auth/auth.guard';
import { NoAuthGuard } from './core/auth/no-auth.guard';

export const routes: Routes = [
  {
    path: '',
    component: DefaultLayout,
    canActivate: [AuthGuard],
    children: [
      {
        path: '',
        loadComponent: () => import('./features/home/home').then(m => m.Home)
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then(m => m.Profile)
      },
      {
        path: 'profile/:profileId',
        loadComponent: () => import('./features/profile/profile').then(m => m.Profile)        
      },
      {
        path: 'friends',
        loadComponent: () => import('./features/friends/friends').then(m => m.Friends)
      },
      {
        path: 'spaces',
        loadComponent: () => import('./features/spaces/spaces').then(m => m.Spaces)
      },
      {
        path: 'explore',
        loadComponent: () => import('./features/explore/explore').then(m => m.Explore)
      },
      {
        path: 'spaces/:spaceId',
        loadComponent: () => import('./features/flurr-space-profile/flurr-space-profile').then(m => m.FlurrSpaceProfile)
      },
      {
        path: 'messages',
        loadComponent: () => import('./features/messages/messages').then(m => m.Messages)
      },
      {
        path: 'notifications',
        loadComponent: () => import('./features/notifications/notifications').then(m => m.Notifications)
      },
      {
        path: 'saved',
        loadComponent: () => import('./features/saved/saved').then(m => m.Saved),
        title: 'Saved - Flairr'
      },
      {
        path: 'flurr/:id',
        loadComponent: () => import('./features/flurr-detail/flurr-detail').then(m => m.FlurrDetailComponent),
        title: 'Post - Flairr'
      },
    ]
  },
  {
    path: '',
    component: SimpleLayout,
    children: [
      {
        path: 'signin',
        canActivate: [NoAuthGuard],
        loadComponent: () => import('./features/signin/signin').then(m => m.Signin)
      },
      {
        path: 'signup',
        canActivate: [NoAuthGuard],
        loadComponent: () => import('./features/signup/signup').then(m => m.Signup)
      },
      {
        path: 'reset-password',
        loadComponent: () => import('./features/reset-password/reset-password').then(m => m.ResetPassword),
        title: 'Reset password - Flairr'
      },
      {
        path: 'auth/callback',
        loadComponent: () => import('./features/auth-callback/auth-callback').then(m => m.AuthCallbackComponent)
      }
    ]
  },
  { path: '**', redirectTo: '' }
];
