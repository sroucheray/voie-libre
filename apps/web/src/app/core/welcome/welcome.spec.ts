import { TestBed } from '@angular/core/testing';
import { provideTestTransloco } from '../../../testing/transloco-testing';
import { LanguageService } from '../i18n/language.service';
import { Welcome } from './welcome';
import { WELCOME_SEEN_KEY, WelcomeScreen } from './welcome-screen';

function setup() {
  TestBed.configureTestingModule({ providers: [provideTestTransloco()] });
  TestBed.inject(LanguageService).use('en');
  const fixture = TestBed.createComponent(Welcome);
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('Welcome', () => {
  beforeEach(() => localStorage.removeItem(WELCOME_SEEN_KEY));
  afterEach(() => localStorage.removeItem(WELCOME_SEEN_KEY));

  it('opens on the first visit and says the app is free, with the donation link', async () => {
    const { fixture, root } = setup();
    await fixture.whenStable();
    expect(root.querySelector('dialog')).not.toBeNull();
    expect(root.querySelector('.welcome__free')?.textContent).toContain('free');
    expect(
      root.querySelector<HTMLAnchorElement>('.welcome__donate')?.href,
    ).toBe('https://liberapay.com/sroucheray');
    expect(root.querySelectorAll('.welcome__ways li')).toHaveLength(2);
  });

  it('closes, remembers it, and stays closed on the next visit', async () => {
    const { fixture, root } = setup();
    await fixture.whenStable();
    // The window must be there before it is closed: a missing button must fail here, not later.
    const start = root.querySelector<HTMLButtonElement>('.welcome__start');
    expect(start).not.toBeNull();
    start!.click();
    // The state first, then what is drawn: a failure says which of the two did not follow.
    expect(TestBed.inject(WelcomeScreen).open()).toBe(false);
    expect(localStorage.getItem(WELCOME_SEEN_KEY)).toBe('1');
    await vi.waitFor(async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      expect(root.querySelector('dialog')).toBeNull();
    });
    TestBed.resetTestingModule();
    expect(TestBed.inject(WelcomeScreen).open()).toBe(false);
  });

  it('comes back when asked to', async () => {
    localStorage.setItem(WELCOME_SEEN_KEY, '1');
    const { fixture, root } = setup();
    await fixture.whenStable();
    expect(root.querySelector('dialog')).toBeNull();
    TestBed.inject(WelcomeScreen).show();
    await fixture.whenStable();
    expect(root.querySelector('dialog')).not.toBeNull();
  });
  it('is a native dialog that is open, and the box has the focus', async () => {
    const { fixture, root } = setup();
    await fixture.whenStable();
    const dialog = root.querySelector('dialog')!;
    expect(dialog.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(root.querySelector('.welcome__box'));
  });

  it('closes on Escape (the dialog cancel event) and on a click on its backdrop, not inside the box', async () => {
    const { fixture, root } = setup();
    await fixture.whenStable();
    const screen = TestBed.inject(WelcomeScreen);
    root.querySelector<HTMLElement>('.welcome__box')!.click();
    expect(screen.open()).toBe(true);
    root.querySelector('dialog')!.dispatchEvent(new Event('cancel'));
    expect(screen.open()).toBe(false);
    screen.show();
    await vi.waitFor(async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      expect(root.querySelector('dialog')).not.toBeNull();
    });
    root.querySelector('dialog')!.click();
    expect(screen.open()).toBe(false);
  });
});
