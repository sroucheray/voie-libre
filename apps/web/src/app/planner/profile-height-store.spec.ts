import { TestBed } from '@angular/core/testing';
import { DEFAULT_SHARE, MAX_SHARE } from './profile-height';
import { PROFILE_HEIGHT_KEY, ProfileHeightStore } from './profile-height-store';

describe('ProfileHeightStore', () => {
  beforeEach(() => localStorage.removeItem(PROFILE_HEIGHT_KEY));
  afterEach(() => localStorage.removeItem(PROFILE_HEIGHT_KEY));

  it('starts at the default share', () => {
    expect(TestBed.inject(ProfileHeightStore).share()).toBe(DEFAULT_SHARE);
  });

  it('keeps the share on the device', () => {
    TestBed.inject(ProfileHeightStore).set(0.45);
    TestBed.resetTestingModule();
    expect(TestBed.inject(ProfileHeightStore).share()).toBe(0.45);
  });

  it('keeps a share above the maximum at the maximum', () => {
    const store = TestBed.inject(ProfileHeightStore);
    store.set(0.9);
    expect(store.share()).toBe(MAX_SHARE);
  });

  it('ignores a stored value that is not a share', () => {
    for (const bad of ['"tall"', '-1', '{', 'null']) {
      localStorage.setItem(PROFILE_HEIGHT_KEY, bad);
      TestBed.resetTestingModule();
      expect(TestBed.inject(ProfileHeightStore).share()).toBe(DEFAULT_SHARE);
    }
  });

  it('still works when the storage is unavailable', () => {
    const getItem = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('blocked');
      });
    const setItem = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('blocked');
      });
    try {
      const store = TestBed.inject(ProfileHeightStore);
      expect(store.share()).toBe(DEFAULT_SHARE);
      store.set(0.4);
      expect(store.share()).toBe(0.4);
    } finally {
      getItem.mockRestore();
      setItem.mockRestore();
    }
  });
});
