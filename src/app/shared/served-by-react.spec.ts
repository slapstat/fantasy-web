import { Component, DestroyRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NotificationService } from '../services/notification.service';
import { YahooConnectReturnService } from '../services/yahoo-connect-return.service';
import {
  BeforeLeavingForReact,
  DOCUMENT_PATH,
  FINISH_BEFORE_LEAVING_MS,
  LEAVE_FOR_REACT,
  routerPath,
  servedByReact,
} from './served-by-react';

@Component({ template: 'an Angular page' })
class AngularPageComponent {}

@Component({ template: 'not found' })
class NotFoundComponent {}

describe('servedByReact', () => {
  let leave: ReturnType<typeof vi.fn<(path: string, replace: boolean) => void>>;
  let documentPath: string;
  let router: Router;

  beforeEach(() => {
    leave = vi.fn<(path: string, replace: boolean) => void>();
    documentPath = '/home';
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'home', component: AngularPageComponent },
          { path: 'whos-hot', component: AngularPageComponent },
          servedByReact('premium'),
          servedByReact('drafts/:id'),
          { path: '**', component: NotFoundComponent },
        ]),
        { provide: LEAVE_FOR_REACT, useValue: leave },
        { provide: DOCUMENT_PATH, useValue: () => documentPath },
      ],
    });
    router = TestBed.inject(Router);
  });

  /** The tab as it is after its first page has loaded. */
  async function onAngularPage(): Promise<void> {
    await router.navigateByUrl('/home');
    leave.mockClear();
  }

  it('loads a page React serves as a page of its own, query and fragment kept', async () => {
    await onAngularPage();

    const landed = await router.navigateByUrl('/premium?checkout=success#plans');

    expect(leave).toHaveBeenCalledWith('/premium?checkout=success#plans', false);
    // Cancelled before the router commits the URL, so this page and its history entry stay.
    expect(landed).toBe(false);
    expect(router.url).toEqual('/home');
  });

  it('matches a route with a parameter', async () => {
    await onAngularPage();

    await router.navigateByUrl('/drafts/abc-123');

    expect(leave).toHaveBeenCalledWith('/drafts/abc-123', false);
  });

  it('hands the page it opens the state the navigation carried', async () => {
    await onAngularPage();

    await router.navigate(['/drafts', 'abc-123'], { state: { renameOnOpen: true } });

    expect(leave).toHaveBeenCalledWith('/drafts/abc-123', false, { renameOnOpen: true });
  });

  it('replaces this page in the history when the navigation was to replace it', async () => {
    await onAngularPage();

    await router.navigate(['/drafts', 'abc-123'], { replaceUrl: true });

    expect(leave).toHaveBeenCalledWith('/drafts/abc-123', true);
  });

  /**
   * nginx gives React the pages it owns, so Angular loaded at one of them is a routing mistake,
   * and loading the address again would come straight back: a reload loop.
   */
  it('answers with the not-found page for a document loaded at the page itself', async () => {
    documentPath = '/premium';

    const landed = await router.navigateByUrl('/premium');

    expect(leave).not.toHaveBeenCalled();
    expect(landed).toBe(true);
    expect(router.url).toEqual('/premium');
  });

  it('still leaves from a first navigation the document was not loaded for', async () => {
    documentPath = '/';

    await router.navigateByUrl('/premium');

    expect(leave).toHaveBeenCalledWith('/premium', false);
  });

  it('leaves a navigation that keeps the address to Angular', async () => {
    await onAngularPage();

    const landed = await router.navigateByUrl('/premium', { skipLocationChange: true });

    expect(leave).not.toHaveBeenCalled();
    expect(landed).toBe(true);
  });

  /** The editor's last edit is still on its way when its My Projections link is pressed. */
  describe('with work the page on screen has to finish', () => {
    let finished: () => void;
    let finish: ReturnType<typeof vi.fn<() => Promise<void>>>;

    beforeEach(() => {
      finish = vi.fn(() => new Promise<void>((resolve) => (finished = resolve)));
      TestBed.inject(BeforeLeavingForReact).add(finish, TestBed.inject(DestroyRef));
    });

    it('leaves once it is finished', async () => {
      await onAngularPage();

      const landing = router.navigateByUrl('/premium');
      await vi.waitFor(() => expect(finish).toHaveBeenCalled());
      await new Promise((resolve) => setTimeout(resolve));
      expect(leave).not.toHaveBeenCalled();
      finished();

      expect(await landing).toBe(false);
      expect(leave).toHaveBeenCalledWith('/premium', false);
      expect(router.url).toEqual('/home');
    });

    it('leaves nothing behind once the user has gone elsewhere in the app meanwhile', async () => {
      await onAngularPage();

      void router.navigateByUrl('/premium');
      await vi.waitFor(() => expect(finish).toHaveBeenCalled());
      await router.navigateByUrl('/whos-hot');
      finished();
      await new Promise((resolve) => setTimeout(resolve));

      expect(leave).not.toHaveBeenCalled();
      expect(router.url).toEqual('/whos-hot');
    });

    it('waits no longer than it may', async () => {
      vi.useFakeTimers();
      try {
        const finishing = TestBed.inject(BeforeLeavingForReact).finish()!;
        let done = false;
        void finishing.then(() => (done = true));

        await vi.advanceTimersByTimeAsync(FINISH_BEFORE_LEAVING_MS - 1);
        expect(done).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(done).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it('has nothing to wait for once the page that had work is gone', () => {
    const page = TestBed.inject(DestroyRef);
    const leaving = TestBed.inject(BeforeLeavingForReact);
    expect(leaving.finish()).toBeNull();
    leaving.add(() => Promise.resolve(), page);
    expect(leaving.finish()).not.toBeNull();

    TestBed.resetTestingModule();

    expect(leaving.finish()).toBeNull();
  });

  /** The editor that cannot find a board says so on its way to the list, which React serves. */
  describe('with toasts on screen', () => {
    afterEach(() => sessionStorage.clear());

    it('takes them along to the page React serves', async () => {
      await onAngularPage();
      TestBed.inject(NotificationService).notice("That projection isn't in this account.");
      leave.mockImplementation(() =>
        expect(sessionStorage.getItem('slapstat.carried-notifications')).toContain(
          "That projection isn't in this account.",
        ),
      );

      await router.navigateByUrl('/premium');

      expect(leave).toHaveBeenCalledTimes(1);
    });
  });

  /** The landing page hands back the page a Yahoo connect started from, which React may serve. */
  describe('with a page handed back from a Yahoo connect', () => {
    afterEach(() => sessionStorage.clear());

    it('takes it along to the page React serves', async () => {
      await onAngularPage();
      const connectReturn = TestBed.inject(YahooConnectReturnService);
      connectReturn.remember('/premium');
      connectReturn.take();
      leave.mockImplementation(() =>
        expect(sessionStorage.getItem('slapstat.yahoo-connect-handed-back')).toContain(
          '"path":"/premium"',
        ),
      );

      await router.navigateByUrl('/premium');

      expect(leave).toHaveBeenCalledTimes(1);
    });

    it('carries nothing when no page was handed back', async () => {
      await onAngularPage();

      await router.navigateByUrl('/premium');

      expect(sessionStorage.getItem('slapstat.yahoo-connect-handed-back')).toBeNull();
    });
  });
});

describe('routerPath', () => {
  it.each([
    ['/premium', '/premium'],
    ['/premium/', '/premium'],
    ['/drafts/abc;tab=picks', '/drafts/abc'],
    ['/', '/'],
  ])('reads %s as the router does: %s', (pathname, expected) => {
    expect(routerPath(pathname)).toEqual(expected);
  });
});
