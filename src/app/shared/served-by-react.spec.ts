import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DOCUMENT_PATH, LEAVE_FOR_REACT, routerPath, servedByReact } from './served-by-react';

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
