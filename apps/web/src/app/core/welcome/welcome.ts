import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  inject,
  viewChild,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { ABOUT_LINKS } from '../about/about-config';
import { Icon } from '../icons/icon';
import { WelcomeScreen } from './welcome-screen';

/** The first screen: what the app does, that it is free, and the two ways to start. */
@Component({
  selector: 'vl-welcome',
  imports: [TranslocoPipe, Icon],
  templateUrl: './welcome.html',
  styleUrl: './welcome.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Welcome {
  protected readonly screen = inject(WelcomeScreen);
  protected readonly links = inject(ABOUT_LINKS);
  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly box = viewChild<ElementRef<HTMLElement>>('box');

  constructor() {
    // The dialog opens as a modal (top layer, backdrop, focus kept inside, Escape handled).
    effect(() => {
      const dialog = this.dialog()?.nativeElement;
      if (!dialog || dialog.open) return;
      // jsdom has no showModal: the dialog still opens, only without its backdrop.
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
      this.box()?.nativeElement.focus();
    });
  }

  /** A click on the dialog itself is a click outside the box, on the backdrop. */
  protected onBackdrop(event: MouseEvent): void {
    if (event.target === this.dialog()?.nativeElement) this.screen.dismiss();
  }
}
