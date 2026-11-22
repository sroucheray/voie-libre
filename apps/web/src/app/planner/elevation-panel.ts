import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { VerticalSwipe } from '../core/gestures/vertical-swipe';
import { FormattingService } from '../core/format/formatting.service';
import {
  GRADE_BANDS,
  PROFILE_HEIGHT,
  PROFILE_WIDTH,
  buildProfile,
  profilePaths,
  sampleAtDistance,
  stretchStats,
  type ElevationProfile,
  type ProfileSample,
} from './elevation-profile';
import { DescentColours } from './descent-colours';
import {
  MAX_SHARE,
  clampHeight,
  heightLimits,
  heightOfShare,
  shareOfHeight,
  stepHeight,
  tierOf,
} from './profile-height';
import { ProfileHeightStore } from './profile-height-store';
import { PlannerStore } from './planner-store';
import { ProfileMini } from './profile-mini';
import { Icon } from '../core/icons/icon';
import {
  SURFACE_COLORS,
  surfaceKey,
  surfaceRuns,
  surfaceShares,
} from './route-surface';

/** Share of the keyboard range moved by one arrow key press. */
const KEY_STEPS = 100;

/** The folded bar in rem (handle and title bar): the same height as `.profile--folded`. */
const FOLDED_BAR_REM = 3.75;

/** A drag that ends this close to the folded bar (px) folds the drawer. */
const FOLD_SLACK_PX = 12;

/** A press that moves less than this (px) is a tap, not a drag. */
const TAP_SLOP_PX = 4;

/**
 * Elevation along the selected route, under the map, coloured by how steep it is. Hovering (or
 * arrow keys) moves a cursor that the map follows with a dot; hovering the route on the map moves
 * the cursor back. Dragging over the chart picks a stretch: its totals show under the chart and
 * the map highlights it; a click or Escape lets it go. The top edge is a handle: pulled, it sets the
 * height of the drawer (kept on the device); folded, it is a bar with the curve.
 */
@Component({
  selector: 'vl-elevation-panel',
  imports: [TranslocoPipe, Icon, VerticalSwipe, ProfileMini],
  templateUrl: './elevation-panel.html',
  styleUrl: './elevation-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[style.height.px]': 'drawerHeight()',
    '(window:resize)': 'onWindowResize()',
  },
})
export class ElevationPanel {
  protected readonly store = inject(PlannerStore);
  protected readonly format = inject(FormattingService);
  protected readonly descents = inject(DescentColours);
  /** Whether the descents of the current profile are coloured by their steepness. */
  protected readonly colourDescents = computed(() =>
    this.descents.coloured(this.store.profile()),
  );
  private readonly heights = inject(ProfileHeightStore);
  /** Folded by default: the bar shows the curve, a tap opens the whole profile. */
  protected readonly open = signal(false);
  private readonly windowHeight = signal(window.innerHeight);
  /** The height while the handle is pulled; `null` the rest of the time. */
  private readonly live = signal<number | null>(null);

  private readonly limits = computed(() =>
    heightLimits(this.windowHeight(), this.rem() * FOLDED_BAR_REM),
  );

  /** The height of the drawer in pixels, or `null` when it is folded (the bar sizes itself). */
  readonly drawerHeight = computed(() =>
    this.open()
      ? (this.live() ??
        clampHeight(
          heightOfShare(this.heights.share(), this.windowHeight()),
          this.limits(),
        ))
      : null,
  );

  /** What the drawer shows at its height. */
  protected readonly tier = computed(() =>
    tierOf(this.drawerHeight() ?? this.limits().min, this.rem()),
  );

  protected readonly maxPercent = Math.round(MAX_SHARE * 100);
  protected readonly minPercent = computed(() =>
    Math.round(shareOfHeight(this.limits().min, this.windowHeight()) * 100),
  );
  /** For screen readers: the height as a percentage of the window (the bar when folded). */
  protected readonly heightPercent = computed(() =>
    Math.round(
      shareOfHeight(
        this.drawerHeight() ?? this.limits().min,
        this.windowHeight(),
      ) * 100,
    ),
  );

  /** Where the handle was pressed, while it is pressed. */
  private resize: { y: number; height: number; moved: boolean } | null = null;

  protected readonly profile = computed(() =>
    buildProfile(this.store.selectedGeometry()),
  );

  /** The line and the filled areas, in a box stretched to the panel. */
  protected readonly paths = computed(() => {
    const profile = this.profile();
    return profile ? profilePaths(profile, this.colourDescents()) : null;
  });

  /**
   * What the route rides on: runs along the chart's distance, and the share of each category.
   * `null` for a route that does not say (imported, saved before it was told).
   */
  protected readonly surface = computed(() => {
    const profile = this.profile();
    const surfaces = this.store.selectedSurfaces();
    if (!profile || surfaces === null) return null;
    const shares = surfaceShares(profile, surfaces);
    if (shares.length === 0) return null;
    const runs = surfaceRuns(surfaces).map((run) => ({
      code: run.code,
      color: SURFACE_COLORS[run.code],
      left: (profile.samples[run.from].distance / profile.totalDistance) * 100,
      width:
        ((profile.samples[run.to].distance -
          profile.samples[run.from].distance) /
          profile.totalDistance) *
        100,
    }));
    return {
      runs,
      shares: shares.map((share) => ({
        ...share,
        color: SURFACE_COLORS[share.code],
        key: surfaceKey(share.code),
      })),
    };
  });

  /** The grade bands, for the legend: "3–6 %", then "15 % +" for the last one. */
  protected readonly legend = GRADE_BANDS.map((from, band) => ({
    band,
    from,
    to: GRADE_BANDS[band + 1] ?? null,
  }));

  /** The stretch picked by dragging: where it sits on the chart and what it adds up to. */
  protected readonly stretch = computed(() => {
    const profile = this.profile();
    const stretch = this.store.stretch();
    if (!profile || !stretch) return null;
    const from = profile.samples[stretch.from];
    const to = profile.samples[stretch.to];
    if (!from || !to) return null;
    const left = (from.distance / profile.totalDistance) * 100;
    const width = ((to.distance - from.distance) / profile.totalDistance) * 100;
    const middle = left + width / 2;
    return {
      left,
      width,
      // The bubble is centred on the stretch, or leans on its edge near the ends of the chart.
      align: middle < 30 ? 'start' : middle > 70 ? 'end' : 'middle',
      anchor: middle < 30 ? left : middle > 70 ? left + width : middle,
      stats: stretchStats(profile, stretch.from, stretch.to),
    };
  });

  /** Where the pointer went down, while it is down. */
  private anchor: number | null = null;
  /** Where a selection made with Shift and the arrow keys started. */
  private keyAnchor: number | null = null;
  /** Whether the pointer moved to another point since it went down. */
  private dragged = false;

  protected readonly cursor = computed<ProfileSample | null>(() => {
    const profile = this.profile();
    const index = this.store.cursor();
    return profile && index !== null ? (profile.samples[index] ?? null) : null;
  });

  protected readonly cursorLeft = computed(() => {
    const profile = this.profile();
    const cursor = this.cursor();
    return profile && cursor
      ? (cursor.distance / profile.totalDistance) * 100
      : 0;
  });

  protected readonly viewBox = `0 0 ${PROFILE_WIDTH} ${PROFILE_HEIGHT}`;

  protected grade(sample: { grade: number }): string {
    const value = this.format.number(sample.grade, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return `${value} %`;
  }

  /** A share of the route, to the whole percent. */
  protected shareOf(fraction: number): string {
    return `${this.format.number(fraction * 100, { maximumFractionDigits: 0 })} %`;
  }

  protected percent(value: number): string {
    return `${this.format.number(value)} %`;
  }

  protected startResize(event: PointerEvent): void {
    if (event.button > 0) return;
    this.resize = {
      y: event.clientY,
      height: this.drawerHeight() ?? this.limits().min,
      moved: false,
    };
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  protected moveResize(event: PointerEvent): void {
    const drag = this.resize;
    if (!drag) return;
    const delta = drag.y - event.clientY;
    if (!drag.moved && Math.abs(delta) < TAP_SLOP_PX) return;
    drag.moved = true;
    const limits = this.limits();
    const height = clampHeight(drag.height + delta, limits);
    // Pulled down onto the bar, the drawer folds; pulled up from it, it opens.
    if (height <= limits.min + FOLD_SLACK_PX) {
      this.open.set(false);
      this.live.set(null);
    } else {
      this.open.set(true);
      this.live.set(height);
    }
  }

  protected endResize(): void {
    const drag = this.resize;
    this.resize = null;
    if (!drag) return;
    if (!drag.moved) {
      this.open.update((open) => !open);
      return;
    }
    const height = this.live();
    this.live.set(null);
    if (height !== null) {
      this.heights.set(shareOfHeight(height, this.windowHeight()));
    }
  }

  protected cancelResize(): void {
    this.resize = null;
    this.live.set(null);
  }

  /** The keys on the handle: arrows change the height, Home folds, End goes to the maximum, Enter or Space fold and unfold. */
  protected onResizeKey(event: KeyboardEvent): void {
    const limits = this.limits();
    const windowHeight = this.windowHeight();
    const current = this.drawerHeight();
    let height: number | null | undefined;
    switch (event.key) {
      case 'ArrowUp':
        // From the folded bar it opens to the last height.
        height =
          current === null
            ? clampHeight(
                heightOfShare(this.heights.share(), windowHeight),
                limits,
              )
            : stepHeight(current, true, windowHeight, limits);
        break;
      case 'ArrowDown':
        height =
          current === null
            ? undefined
            : stepHeight(current, false, windowHeight, limits);
        if (height !== undefined && height <= limits.min + FOLD_SLACK_PX) {
          height = null;
        }
        break;
      case 'Home':
        height = null;
        break;
      case 'End':
        height = limits.max;
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        this.open.update((open) => !open);
        return;
      default:
        return;
    }
    event.preventDefault();
    if (height === undefined) return;
    if (height === null) {
      this.open.set(false);
    } else {
      this.open.set(true);
      this.heights.set(shareOfHeight(height, windowHeight));
    }
  }

  /** The drawer is a share of the window: it follows when the window is resized. */
  onWindowResize(): void {
    this.windowHeight.set(window.innerHeight);
  }

  /** The size of a rem in pixels. */
  private rem(): number {
    return (
      parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
    );
  }

  /** The bubble over the chart is not the chart: it starts, moves and ends no selection. */
  protected keepOut(event: Event): void {
    event.stopPropagation();
  }

  protected onPointerDown(event: PointerEvent): void {
    const profile = this.profile();
    if (!profile || event.button !== 0) return;
    const index = this.indexAt(profile, event);
    if (index === null) return;
    this.anchor = index;
    this.dragged = false;
    // The drag goes on when the pointer leaves the chart.
    const plot = event.currentTarget as HTMLElement;
    try {
      plot.setPointerCapture?.(event.pointerId);
    } catch {
      // No such pointer (a synthetic event): the drag still works inside the chart.
    }
  }

  protected onPointerMove(event: PointerEvent): void {
    const profile = this.profile();
    if (!profile) return;
    const index = this.indexAt(profile, event);
    if (index === null) return;
    this.store.cursor.set(index);
    if (this.anchor !== null && (this.dragged || index !== this.anchor)) {
      this.dragged = true;
      this.store.selectStretch([this.anchor, index]);
    }
  }

  protected onPointerUp(): void {
    // A press that did not move is a click: it lets the stretch go.
    if (this.anchor !== null && !this.dragged) this.store.selectStretch(null);
    this.anchor = null;
  }

  protected onPointerCancel(): void {
    this.anchor = null;
  }

  protected onPointerLeave(): void {
    this.store.cursor.set(null);
  }

  private indexAt(
    profile: ElevationProfile,
    event: PointerEvent,
  ): number | null {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (box.width === 0) return null;
    const ratio = Math.min(
      1,
      Math.max(0, (event.clientX - box.left) / box.width),
    );
    return sampleAtDistance(profile, ratio * profile.totalDistance).index;
  }

  protected onKeydown(event: KeyboardEvent): void {
    const profile = this.profile();
    if (!profile) return;
    const last = profile.samples.length - 1;
    const step = Math.max(1, Math.round(last / KEY_STEPS));
    const current = this.store.cursor();
    let next: number | null = null;
    if (event.key === 'ArrowRight')
      next = Math.min(last, (current ?? -step) + step);
    else if (event.key === 'ArrowLeft')
      next = Math.max(0, (current ?? step) - step);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = last;
    else if (event.key === 'Escape') {
      this.store.cursor.set(null);
      this.store.selectStretch(null);
      this.anchor = null;
      this.keyAnchor = null;
    }
    if (next !== null) {
      event.preventDefault();
      // With Shift, the keys stretch a selection from where the cursor was.
      if (!event.shiftKey) this.keyAnchor = null;
      else this.keyAnchor ??= current ?? next;
      this.store.cursor.set(next);
      if (this.keyAnchor !== null) {
        this.store.selectStretch([this.keyAnchor, next]);
      }
    }
  }
}
