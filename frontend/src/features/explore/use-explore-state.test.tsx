// @ts-nocheck -- CRA's development compiler does not load Jest globals for colocated tests.
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {useExploreState} from './use-explore-state';

function View() { return <span>{useExploreState().view}</span>; }

it.each([
  ['/map', false, 'map'],
  ['/map', true, 'split'],
  ['/map?publicReportId=report-1', false, 'map'],
  ['/map?publicReportId=report-1', true, 'map'],
  ['/map?publicReportId=report-1&view=list', false, 'list'],
])('opens %s with desktop=%s as %s', (url, desktop, expected) => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const originalMatchMedia = window.matchMedia;
  const originalUrl = window.location.href;
  window.matchMedia = jest.fn(() => ({matches: desktop}));
  window.history.replaceState({}, '', url);
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    act(() => root.render(<View />));
    expect(container.textContent).toBe(expected);
  } finally {
    act(() => root.unmount());
    window.history.replaceState({}, '', originalUrl);
    window.matchMedia = originalMatchMedia;
  }
});

it('restores the view and selected case on history changes and adapts split to phone width', () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const originalMatchMedia = window.matchMedia;
  const originalUrl = window.location.href;
  let resize;
  const media = {matches:true, addEventListener: (_,cb) => {resize=cb;}, removeEventListener:jest.fn()};
  window.matchMedia = () => media;
  window.history.replaceState({}, '', '/map?view=list');
  let state;
  function Harness() {state = useExploreState(); return null;}
  const root = createRoot(document.createElement('div'));
  try {
    act(() => root.render(<Harness />));
    act(() => state.navigate({view:'split',personId:'case/1'}));
    expect(window.location.search).toContain('personId=case%2F1');
    expect(state.view).toBe('split');
    media.matches=false;
    act(() => resize());
    expect(state.view).toBe('map');
    window.history.replaceState({}, '', '/map?view=list');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(state.view).toBe('list');
    expect(state.personId).toBeNull();
    window.history.replaceState({}, '', '/map?personId=case%2F1');
    act(() => window.dispatchEvent(new PopStateEvent('popstate')));
    expect(state.personId).toBe('case/1');
    expect(state.view).toBe('map');
  } finally {
    act(() => root.unmount());
    window.history.replaceState({}, '', originalUrl);
    window.matchMedia = originalMatchMedia;
  }
});
