import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig)
  .then(() => {
    const initial = document.getElementById('initial-loading');
    const appRoot = document.querySelector('app-root');

    function removeInitial() {
      if (initial && initial.parentNode) {
        initial.parentNode.removeChild(initial);
      }
    }

    if (!initial) return;

    if (!appRoot) {
      // No app root found, remove initial after short delay
      setTimeout(removeInitial, 500);
      return;
    }

    // Remove the initial loader once:
    // 1. A page-specific .loading-screen appears (like profile's custom loader)
    // 2. Real content is rendered (headers, main sections, etc.)
    const isReady = () =>
      // A page-specific loader took over, or a routed page has rendered (anything
      // next to a <router-outlet>). Checking for header/main/nav used to miss pages
      // like sign-in and left them behind a blank screen until the 4s fallback.
      !!appRoot.querySelector('.loading-screen') || !!appRoot.querySelector('router-outlet ~ *');

    const finish = () => {
      removeInitial();
      observer.disconnect();
      clearTimeout(fallbackHandle);
    };

    const observer = new MutationObserver(() => {
      if (isReady()) finish();
    });

    observer.observe(appRoot, { childList: true, subtree: true, attributes: false });

    // Fallback: ensure the initial loader is removed after 4s to avoid long stuck screen
    const fallbackHandle = setTimeout(finish, 4000);

    // The page may already be rendered by the time bootstrap resolves, in which
    // case no further mutation will arrive: check once now.
    if (isReady()) finish();
  })
  .catch((err) => console.error(err));
