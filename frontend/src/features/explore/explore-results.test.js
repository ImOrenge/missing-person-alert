import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import ExploreCaseList from './ExploreCaseList';
import ExploreMapSheet from './ExploreMapSheet';
import PublicReportList from './PublicReportList';

jest.mock('../../components/analytics/CaseImpressionTracker', () => ({children}) => children(null));

const persons = [
  {id:'first/1',name:'김○○',location:{address:'서울'},missingDate:'2026-11-03',clothes:'남색 외투'},
  {id:'next',name:'이○○',location:{address:'부산'},missingDate:'2026-11-02'},
];
let host, root;
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

it('keeps a single search owner and gives a useful empty state for filtered cases', () => {
  const onSelect = jest.fn();
  const props = {persons,view:'list',selectedPersonId:persons[0].id,onSelect,query:''};
  act(() => root.render(<ExploreCaseList {...props} />));
  expect(host.querySelector('input')).toBeNull();
  expect(host.querySelector('[aria-pressed=true]').textContent).toContain('서울');
  act(() => host.querySelector('[aria-pressed=false]').click());
  expect(onSelect).toHaveBeenCalledWith('next');
  act(() => root.render(<ExploreCaseList {...props} persons={[]} query="없는 지역" />));
  expect(host.querySelector('[role=status]').textContent).toContain('검색어');
});

it('keeps detail mounting, encoded reporting links, selection clearing and keyboard browsing', () => {
  const onSelect = jest.fn(), onReturn = jest.fn(), onClear = jest.fn(), detailRef = React.createRef();
  act(() => root.render(<ExploreMapSheet persons={persons} selectedId={persons[0].id}
    onSelect={onSelect} onReturn={onReturn} onClear={onClear} detailRef={detailRef} returnLabel="목록으로 돌아가기" />));
  const grip = host.querySelector('.f-explore-sheet__handle button');
  expect(detailRef.current).toBeNull();
  act(() => grip.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
  expect(onSelect).toHaveBeenCalledWith('next');
  act(() => grip.click());
  expect(detailRef.current).not.toBeNull();
  expect(host.querySelector('a').getAttribute('href')).toBe('/reports/new?personId=first%2F1');
  const actions = [...host.querySelectorAll('.f-explore-sheet__details button')];
  expect(actions.filter(button => button.textContent === '정보 공유')).toHaveLength(1);
  act(() => actions.find(button => button.textContent === '사건 선택 해제').click());
  expect(onClear).toHaveBeenCalledTimes(1);
  act(() => host.querySelector('.f-explore-sheet__actions button:nth-child(2)').click());
  expect(onReturn).toHaveBeenCalledTimes(1);
  act(() => grip.click());
  expect(detailRef.current).toBeNull();
});

it('collapses reviewed reports without changing the selected report', () => {
  const onSelect = jest.fn();
  const items = [{id:'r',publicStatus:'approved',publicRadiusM:500,publicLocationText:'서울',occurredAt:'2026-12-01'}];
  act(() => root.render(<PublicReportList items={items} selectedId="r" onSelect={onSelect} />));
  const toggle = host.querySelector('h2 button');
  expect(toggle.getAttribute('aria-expanded')).toBe('true');
  act(() => toggle.click());
  expect(host.querySelector('article')).toBeNull();
  act(() => toggle.click());
  act(() => host.querySelector('article button[aria-pressed=true]').click());
  expect(onSelect).toHaveBeenCalledWith('r');
});

it('reserves the map for browsing until a case is selected', () => {
  const onSelect = jest.fn();
  act(() => root.render(<ExploreMapSheet persons={persons} selectedId={null}
    onSelect={onSelect} onReturn={() => {}} onClear={() => {}} detailRef={null} returnLabel="목록으로 돌아가기" />));
  expect(host.querySelector('.f-explore-sheet__handle')).toBeNull();
  expect(host.querySelector('a')).toBeNull();
  act(() => host.querySelector('button:last-child').click());
  expect(onSelect).toHaveBeenCalledWith(persons[0].id);
});
