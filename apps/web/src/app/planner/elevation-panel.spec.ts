import { TestBed } from '@angular/core/testing';
import { provideTestTransloco } from '../../testing/transloco-testing';
import { LanguageService } from '../core/i18n/language.service';
import { DESCENT_COLOURS_KEY } from './descent-colours';
import { PROFILE_HEIGHT_KEY } from './profile-height-store';
import { ElevationPanel } from './elevation-panel';
import { PlannerStore } from './planner-store';

const geometry: [number, number, number][] = Array.from(
  { length: 11 },
  (_, i) => [3, 45 + i * 0.001, 100 + i * 10],
);

async function setup(withRoute = true, surfaces?: string, open = true) {
  TestBed.configureTestingModule({ providers: [provideTestTransloco()] });
  TestBed.inject(LanguageService).use('en');
  const store = TestBed.inject(PlannerStore);
  if (withRoute) {
    store.setRoutes([
      {
        geometry,
        distanceMeters: 1110,
        ascentMeters: 100,
        durationSeconds: 300,
        ...(surfaces === undefined ? {} : { surfaces }),
      },
    ]);
  }
  const fixture = TestBed.createComponent(ElevationPanel);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  // It starts folded: most tests look at the whole profile, so open it as tall as it goes.
  if (open && withRoute) {
    root
      .querySelector<HTMLElement>('.handle')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
  }
  return { store, fixture, root };
}

describe('ElevationPanel', () => {
  beforeEach(() => {
    localStorage.removeItem(DESCENT_COLOURS_KEY);
    localStorage.removeItem(PROFILE_HEIGHT_KEY);
  });
  afterEach(() => {
    localStorage.removeItem(DESCENT_COLOURS_KEY);
    localStorage.removeItem(PROFILE_HEIGHT_KEY);
  });

  it('shows nothing without a route', async () => {
    const { root } = await setup(false);
    expect(root.querySelector('.profile')).toBeNull();
  });

  it('draws the profile with its elevation range', async () => {
    const { root } = await setup();
    expect(root.querySelector('path.line')).not.toBeNull();
    expect(root.querySelector('.axis')?.textContent).toContain('200');
    expect(root.querySelector('.axis')?.textContent).toContain('100');
  });

  it('moves the cursor with the arrow keys and shows distance, elevation and grade', async () => {
    const { store, fixture, root } = await setup();
    const plot = root.querySelector<HTMLElement>('.plot')!;
    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'End' }));
    await fixture.whenStable();
    expect(store.cursor()).toBe(10);
    const tooltip = root.querySelector('.tooltip')!.textContent!;
    expect(tooltip).toContain('200');
    expect(tooltip).toContain('%');

    plot.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(store.cursor()).toBeNull();
    expect(root.querySelector('.tooltip')).toBeNull();
  });

  it('puts the cursor where the pointer is and clears it on leave', async () => {
    const { store, fixture, root } = await setup();
    const plot = root.querySelector<HTMLElement>('.plot')!;
    plot.getBoundingClientRect = () =>
      ({ left: 0, width: 200, top: 0, height: 100 }) as DOMRect;
    plot.dispatchEvent(
      new PointerEvent('pointermove', { clientX: 100, bubbles: true }),
    );
    expect(store.cursor()).toBe(5);
    plot.dispatchEvent(new PointerEvent('pointerleave'));
    expect(store.cursor()).toBeNull();
  });

  it('shows what the route rides on under the chart, with the share of each', async () => {
    // Ten segments of about 111 m: 6 paved, 3 unpaved, 1 path.
    const { root } = await setup(true, 'pppppp' + 'uuu' + 's');
    const runs = [...root.querySelectorAll<HTMLElement>('.surface__run')];
    expect(runs).toHaveLength(3);
    // The first run is 60 % of the distance, from the start.
    expect(runs[0].style.left).toBe('0%');
    expect(parseFloat(runs[0].style.width)).toBeCloseTo(60, 0);
    const legend = [...root.querySelectorAll('.surface-legend li')].map((li) =>
      li.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(legend).toHaveLength(3);
    expect(legend[0]).toMatch(/^Paved 60 % \(/);
    expect(legend[1]).toMatch(/^Unpaved or rough 30 % \(/);
    expect(legend[2]).toMatch(/^Path 10 % \(/);
  });

  it('offers to calculate the surface of a route that does not say, and the button asks for it', async () => {
    const { store, fixture, root } = await setup(true);
    store.loadSaved({
      points: [
        [3, 45],
        [3, 45.01],
      ],
      profile: 'road',
      geometry,
      distanceMeters: 1110,
      ascentMeters: 100,
      durationSeconds: 300,
    });
    await fixture.whenStable();
    const note = root.querySelector('.surface-missing')!;
    expect(note.textContent).toContain('no surface information');
    const before = store.recomputeCount();
    note.querySelector('button')!.click();
    expect(store.recomputeCount()).toBe(before + 1);
  });

  it('says a loop from a place to itself cannot be calculated again, with no button', async () => {
    const { store, fixture, root } = await setup(true);
    store.loadSaved({
      points: [
        [3, 45],
        [3, 45],
      ],
      profile: 'road',
      geometry,
      distanceMeters: 1110,
      ascentMeters: 100,
      durationSeconds: 300,
    });
    await fixture.whenStable();
    const note = root.querySelector('.surface-missing')!;
    expect(note.textContent).toContain('cannot be calculated again');
    expect(note.querySelector('button')).toBeNull();
  });

  it('shows no surface bar for a route that does not say, or whose codes do not fit', async () => {
    expect((await setup(true)).root.querySelector('.surface')).toBeNull();
    TestBed.resetTestingModule();
    const { root } = await setup(true, 'ppp');
    expect(root.querySelector('.surface')).toBeNull();
    expect(root.querySelector('.surface-legend')).toBeNull();
  });

  it('colours the chart by grade and explains the colours', async () => {
    const { root } = await setup();
    expect(root.querySelectorAll('path.area').length).toBeGreaterThan(0);
    // 10 m up every 111 m is about 9 %: the third band.
    expect(root.querySelector('path.area--2')).not.toBeNull();
    expect(root.querySelectorAll('.legend li')).toHaveLength(5);
    expect(root.querySelector('.legend')?.textContent).toContain('3–6 %');
  });

  it('selects a stretch by dragging and shows what it adds up to', async () => {
    const { store, fixture, root } = await setup();
    const plot = root.querySelector<HTMLElement>('.plot')!;
    plot.getBoundingClientRect = () =>
      ({ left: 0, width: 200, top: 0, height: 100 }) as DOMRect;
    const pointer = (type: string, clientX: number) =>
      plot.dispatchEvent(
        new PointerEvent(type, { clientX, button: 0, bubbles: true }),
      );

    pointer('pointerdown', 120);
    pointer('pointermove', 40);
    pointer('pointerup', 40);
    await fixture.whenStable();

    expect(store.stretch()).toEqual({ from: 2, to: 6 });
    expect(root.querySelector('.selection')).not.toBeNull();
    const text = root.querySelector('.bubble')!.textContent!;
    expect(text).toContain('445 m');
    expect(text).toContain('↑ 40 m');
    expect(text).toContain('↓ 0 m');
    expect(text).toContain('9.0 %');

    // Moving without pressing keeps it; a click lets it go.
    pointer('pointermove', 180);
    expect(store.stretch()).toEqual({ from: 2, to: 6 });
    pointer('pointerdown', 180);
    pointer('pointerup', 180);
    await fixture.whenStable();
    expect(store.stretch()).toBeNull();
    expect(root.querySelector('.selection')).toBeNull();
  });

  it('offers to zoom the map on the selected stretch, only once there is one, and never by itself', async () => {
    const { store, fixture, root } = await setup();
    expect(root.querySelector('.bubble')).toBeNull();
    store.selectStretch([2, 6]);
    await fixture.whenStable();
    // Selecting does not move the map.
    expect(store.viewRequest()).toBeNull();
    const button = root.querySelector<HTMLButtonElement>('.bubble__zoom')!;
    expect(button.title).toBe('Zoom on the map');
    expect(button.getAttribute('aria-label')).toBe(
      'Zoom the map on the selected stretch',
    );
    button.click();
    // The map is asked to glide to the vertices 2 to 6 of the route.
    expect(store.viewRequest()?.animate).toBe(true);
    expect(store.viewRequest()?.geometry).toEqual(geometry.slice(2, 7));
    // Letting the selection go removes the button and does not move the map again.
    const id = store.viewRequest()!.id;
    store.selectStretch(null);
    await fixture.whenStable();
    expect(root.querySelector('.bubble')).toBeNull();
    expect(store.viewRequest()?.id).toBe(id);
  });

  it('puts the bubble by the selection, leaning on the edge near the ends, and keeps it out of the selection', async () => {
    const { store, fixture, root } = await setup();
    store.selectStretch([4, 6]);
    await fixture.whenStable();
    const bubble = () => root.querySelector<HTMLElement>('.bubble')!;
    expect(bubble().classList.contains('bubble--start')).toBe(false);
    expect(bubble().classList.contains('bubble--end')).toBe(false);
    expect(bubble().style.left).toBe('50%');
    store.selectStretch([0, 2]);
    await fixture.whenStable();
    expect(bubble().classList.contains('bubble--start')).toBe(true);
    store.selectStretch([8, 10]);
    await fixture.whenStable();
    expect(bubble().classList.contains('bubble--end')).toBe(true);
    // A press on the bubble does not reach the chart: it neither starts nor ends a selection.
    bubble().dispatchEvent(
      new PointerEvent('pointerdown', { button: 0, bubbles: true }),
    );
    bubble().dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    expect(store.stretch()).toEqual({ from: 8, to: 10 });
  });

  describe('descent colours', () => {
    // Up, then down: one run of climbs, one of descents.
    const hill: [number, number, number][] = Array.from(
      { length: 11 },
      (_, i) => [3, 45 + i * 0.001, 100 + (i <= 5 ? i : 10 - i) * 20],
    );
    const bands = (root: HTMLElement) =>
      Array.from(root.querySelectorAll('path.area')).map((path) =>
        path.getAttribute('class'),
      );

    it('leaves the descents neutral on road and colours them on trail, with a switch for each profile', async () => {
      const { store, fixture, root } = await setup();
      store.setRoutes([
        {
          geometry: hill,
          distanceMeters: 1110,
          ascentMeters: 100,
          durationSeconds: 300,
        },
      ]);
      await fixture.whenStable();
      const switchBox = () =>
        root.querySelector<HTMLInputElement>('.descents input')!;
      expect(switchBox().checked).toBe(false);
      // Steep climbs keep their colour; the descent takes the flat one.
      expect(bands(root)[0]).toBe('area area--4');
      expect(bands(root).at(-1)).toBe('area area--0');
      const roadBands = bands(root);
      store.setProfile('trail');
      await fixture.whenStable();
      expect(switchBox().checked).toBe(true);
      expect(bands(root)).not.toEqual(roadBands);
      // The choice is for the profile: turning it off on trail leaves road as it was.
      switchBox().click();
      await fixture.whenStable();
      expect(bands(root)).toEqual(roadBands);
      store.setProfile('road');
      await fixture.whenStable();
      expect(switchBox().checked).toBe(false);
    });
  });

  it('selects with Shift and the arrow keys, and Escape clears', async () => {
    const { store, fixture, root } = await setup();
    const plot = root.querySelector<HTMLElement>('.plot')!;
    const key = (name: string, shiftKey = false) =>
      plot.dispatchEvent(new KeyboardEvent('keydown', { key: name, shiftKey }));
    key('Home');
    key('ArrowRight', true);
    key('ArrowRight', true);
    expect(store.stretch()).toEqual({ from: 0, to: 2 });

    key('Escape');
    await fixture.whenStable();
    expect(store.stretch()).toBeNull();
  });

  it('drops the stretch when the route changes', async () => {
    const { store } = await setup();
    store.selectStretch([1, 4]);
    expect(store.stretch()).toEqual({ from: 1, to: 4 });
    store.setRoutes([
      {
        geometry: geometry.slice(0, 6),
        distanceMeters: 555,
        ascentMeters: 50,
        durationSeconds: 150,
      },
    ]);
    expect(store.stretch()).toBeNull();
  });

  it('collapses and expands', async () => {
    const { fixture, root } = await setup();
    root.querySelector<HTMLElement>('header')!.click();
    await fixture.whenStable();
    expect(root.querySelector('.plot')).toBeNull();
    root.querySelector<HTMLElement>('header')!.click();
    await fixture.whenStable();
    expect(root.querySelector('.plot')).not.toBeNull();
  });

  it('shows the curve in the header while folded, and not when open', async () => {
    const { fixture, root } = await setup();
    expect(root.querySelector('vl-profile-mini')).toBeNull();
    root.querySelector<HTMLElement>('header')!.click();
    await fixture.whenStable();
    expect(
      root.querySelector('header vl-profile-mini .mini svg'),
    ).not.toBeNull();
    expect(root.querySelector('vl-profile-mini .mini p')).toBeNull();
    root.querySelector<HTMLElement>('header')!.click();
    await fixture.whenStable();
    expect(root.querySelector('vl-profile-mini')).toBeNull();
  });
  describe('height handle', () => {
    const windowHeight = () => window.innerHeight;
    const bar = () => 3.75 * 16;
    const host = (fixture: { nativeElement: HTMLElement }) =>
      fixture.nativeElement as HTMLElement;
    const handle = (root: HTMLElement) =>
      root.querySelector<HTMLElement>('.handle')!;
    const key = (el: HTMLElement, name: string) =>
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: name, bubbles: true }),
      );
    const pointer = (el: HTMLElement, type: string, clientY: number) =>
      el.dispatchEvent(
        new PointerEvent(type, { clientY, button: 0, bubbles: true }),
      );

    it('is a horizontal separator with its range in percent of the window', async () => {
      const { root } = await setup(true, undefined, false);
      const el = handle(root);
      expect(el.getAttribute('role')).toBe('separator');
      expect(el.getAttribute('aria-orientation')).toBe('horizontal');
      expect(el.getAttribute('aria-valuemax')).toBe('60');
      expect(Number(el.getAttribute('aria-valuemin'))).toBe(
        Math.round((bar() / windowHeight()) * 100),
      );
      // Folded: at the minimum.
      expect(el.getAttribute('aria-valuenow')).toBe(
        el.getAttribute('aria-valuemin'),
      );
    });

    it('is folded by default, with no height of its own', async () => {
      const { fixture } = await setup(true, undefined, false);
      expect(host(fixture).style.height).toBe('');
    });

    it('opens at 30 % of the window the first time, and sets the height of the drawer', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'ArrowUp');
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.3 * windowHeight())}px`,
      );
      expect(root.querySelector('.plot')).not.toBeNull();
    });

    it('moves by a step with the arrow keys and keeps the height on the device', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'ArrowUp');
      key(handle(root), 'ArrowUp');
      await fixture.whenStable();
      const step = Math.round(windowHeight() * 0.02);
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.3 * windowHeight()) + step}px`,
      );
      expect(Number(localStorage.getItem(PROFILE_HEIGHT_KEY))).toBeCloseTo(
        0.32,
        1,
      );
      key(handle(root), 'ArrowDown');
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.3 * windowHeight())}px`,
      );
    });

    it('goes to the maximum with End, and folds with Home', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'End');
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.6 * windowHeight())}px`,
      );
      key(handle(root), 'Home');
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe('');
      expect(root.querySelector('.plot')).toBeNull();
    });

    it('folds when an arrow down reaches the bar, and does nothing more when folded', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'End');
      for (let i = 0; i < 100; i++) key(handle(root), 'ArrowDown');
      await fixture.whenStable();
      expect(root.querySelector('.plot')).toBeNull();
      key(handle(root), 'ArrowDown');
      await fixture.whenStable();
      expect(root.querySelector('.plot')).toBeNull();
    });

    it('folds and unfolds with Enter and Space, back to the last height', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'End');
      key(handle(root), 'Enter');
      await fixture.whenStable();
      expect(root.querySelector('.plot')).toBeNull();
      key(handle(root), ' ');
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.6 * windowHeight())}px`,
      );
    });

    it('follows the pointer while it is pulled, and keeps the height on release', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      const el = handle(root);
      pointer(el, 'pointerdown', 700);
      pointer(el, 'pointermove', 500);
      await fixture.whenStable();
      // Pulled up by 200 px from the bar.
      expect(host(fixture).style.height).toBe(`${bar() + 200}px`);
      pointer(el, 'pointerup', 500);
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(((bar() + 200) / windowHeight()) * windowHeight())}px`,
      );
      expect(Number(localStorage.getItem(PROFILE_HEIGHT_KEY))).toBeCloseTo(
        (bar() + 200) / windowHeight(),
        3,
      );
    });

    it('never goes over 60 % of the window', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      const el = handle(root);
      pointer(el, 'pointerdown', 700);
      pointer(el, 'pointermove', -5000);
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.6 * windowHeight())}px`,
      );
    });

    it('folds when it is pulled down onto the bar, keeping the last height', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'End');
      const stored = localStorage.getItem(PROFILE_HEIGHT_KEY);
      const el = handle(root);
      pointer(el, 'pointerdown', 100);
      pointer(el, 'pointermove', 5000);
      pointer(el, 'pointerup', 5000);
      await fixture.whenStable();
      expect(root.querySelector('.plot')).toBeNull();
      expect(localStorage.getItem(PROFILE_HEIGHT_KEY)).toBe(stored);
    });

    it('treats a press that does not move as a tap that folds and unfolds', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      const el = handle(root);
      pointer(el, 'pointerdown', 300);
      pointer(el, 'pointerup', 301);
      await fixture.whenStable();
      expect(root.querySelector('.plot')).not.toBeNull();
      pointer(el, 'pointerdown', 300);
      pointer(el, 'pointerup', 300);
      await fixture.whenStable();
      expect(root.querySelector('.plot')).toBeNull();
    });

    it('leaves the height as it was when the pull is cancelled', async () => {
      const { fixture, root } = await setup(true, undefined, false);
      key(handle(root), 'End');
      const el = handle(root);
      pointer(el, 'pointerdown', 400);
      pointer(el, 'pointermove', 600);
      pointer(el, 'pointercancel', 600);
      await fixture.whenStable();
      expect(host(fixture).style.height).toBe(
        `${Math.round(0.6 * windowHeight())}px`,
      );
    });
  });
  describe('content by height', () => {
    const open = async (height: number) => {
      const made = await setup(true, 'pppppp' + 'uuu' + 's', false);
      const el = made.root.querySelector<HTMLElement>('.handle')!;
      const bar = 3.75 * 16;
      el.dispatchEvent(
        new PointerEvent('pointerdown', {
          clientY: 1000,
          button: 0,
          bubbles: true,
        }),
      );
      el.dispatchEvent(
        new PointerEvent('pointermove', {
          clientY: 1000 - (height - bar),
          bubbles: true,
        }),
      );
      el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
      await made.fixture.whenStable();
      return made;
    };
    const has = (root: HTMLElement, selector: string) =>
      root.querySelector(selector) !== null;

    it('shows only the thin curve and the cursor figure when low', async () => {
      const { root, store, fixture } = await open(120);
      expect(has(root, 'path.line')).toBe(true);
      expect(has(root, 'path.area')).toBe(false);
      for (const part of [
        '.axis',
        '.distances',
        '.surface',
        '.details',
        '.surface-legend',
        '.source',
      ]) {
        expect(has(root, part)).toBe(false);
      }
      store.cursor.set(5);
      await fixture.whenStable();
      expect(has(root, '.tooltip')).toBe(true);
    });

    it('adds the axes, the grade bands and the distances when medium', async () => {
      const { root } = await open(250);
      expect(has(root, '.axis')).toBe(true);
      expect(has(root, 'path.area')).toBe(true);
      expect(has(root, '.distances')).toBe(true);
      for (const part of ['.surface', '.details', '.surface-legend']) {
        expect(has(root, part)).toBe(false);
      }
    });

    it('still highlights a selected stretch when medium, without the bubble', async () => {
      const { root, store, fixture } = await open(250);
      store.selectStretch([2, 6]);
      await fixture.whenStable();
      expect(has(root, '.selection')).toBe(true);
      expect(has(root, '.bubble')).toBe(false);
      // Screen readers are still told.
      expect(
        root.querySelector('[role="status"].visually-hidden')!.textContent,
      ).toContain('Selection');
    });

    it('shows the surface, the legends, the stretch figures and the source when tall', async () => {
      const { root, store, fixture } = await open(460);
      store.selectStretch([2, 6]);
      await fixture.whenStable();
      for (const part of [
        '.axis',
        'path.area',
        '.distances',
        '.surface',
        '.details',
        '.surface-legend',
        '.bubble',
      ]) {
        expect(has(root, part)).toBe(true);
      }
    });
  });
});
