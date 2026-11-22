import { Injectable, signal } from '@angular/core';
import { sanitizeShare } from './profile-height';

/** Where the height is kept on the device. */
export const PROFILE_HEIGHT_KEY = 'voie-libre.profile-height';

/**
 * The height the elevation profile drawer had when it was last open, as a share of the window.
 * A setting kept on the device (`localStorage`), never sent. Whether the drawer is folded is not
 * kept: it starts folded at each visit.
 */
@Injectable({ providedIn: 'root' })
export class ProfileHeightStore {
  private readonly value = signal(this.read());

  /** The last open height, as a share of the window (the default before any choice). */
  readonly share = this.value.asReadonly();

  set(share: number): void {
    this.value.set(sanitizeShare(share));
    try {
      localStorage.setItem(PROFILE_HEIGHT_KEY, JSON.stringify(this.value()));
    } catch {
      // Storage refused (private window): the height holds until the page is closed.
    }
  }

  private read(): number {
    try {
      return sanitizeShare(
        JSON.parse(localStorage.getItem(PROFILE_HEIGHT_KEY) ?? 'null'),
      );
    } catch {
      return sanitizeShare(null);
    }
  }
}
