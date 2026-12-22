import { Component, inject, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ThemeService } from './core/services/theme.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    RouterOutlet  ],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App {
  protected readonly title = signal('Flairr');

  // Created at startup on every page (including sign-in), so "system" keeps
  // following the OS setting even where the header with the switch isn't shown.
  private readonly theme = inject(ThemeService);
}
