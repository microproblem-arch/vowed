import { Component, signal } from '@angular/core';
import { RouterOutlet } from '@angular/router';

@Component({
  imports: [RouterOutlet],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app-shell.html',
})
export class App {
  /** The first page can wait for the backend, such as when a guest opens an invitation. */
  protected readonly pageShown = signal(false);
}
