import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { useVisitField } from './use-visit-field';

it('restores only the original visit and keeps typed text out of the URL and history payload', () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const host = document.createElement('div');
  const root = createRoot(host);
  function Field() {
    const [query, change] = useVisitField('query', '');
    return <button onClick={() => change('비공개입력')}>{query}</button>;
  }
  window.history.replaceState({ existing: true }, '', '/');
  act(() => root.render(<Field />));
  act(() => host.querySelector('button').click());
  const visit = window.history.state;
  expect(visit.existing).toBe(true);
  expect(JSON.stringify(visit)).not.toContain('비공개입력');
  expect(window.location.search).toBe('');
  window.history.pushState({}, '', '/');
  act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
  expect(host.textContent).toBe('');
  window.history.replaceState(visit, '', '/');
  act(() => { window.dispatchEvent(new PopStateEvent('popstate')); });
  expect(host.textContent).toBe('비공개입력');
  act(() => root.unmount());
  window.history.replaceState({}, '', '/');
});
