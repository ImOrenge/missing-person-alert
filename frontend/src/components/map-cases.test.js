import { isMapPoint, KOREA_BOUNDS, shouldListGroup, visibleCases } from './map-cases';

const view = {...KOREA_BOUNDS, zoom: 6};
const person = (id, lat = 37.56, lng = 126.98) => ({id, location: {lat, lng}});

test('national overview represents every valid case exactly once with few markers', () => {
  const people = Array.from({length: 3446}, (_, i) =>
    person(String(i), 33.2 + (i % 53) / 10, 125 + (i % 62) / 10));
  const {singles, groups} = visibleCases(people, view, []);
  expect(singles.length + groups.length).toBeLessThan(120);
  expect([...singles, ...groups.flatMap(group => group.persons)].map(p => p.id).sort())
    .toEqual(people.map(p => p.id).sort());
});

test('preserves selected detail offscreen, hides distant and missing coordinates', () => {
  const selected = person('selected', 51, 1);
  const result = visibleCases([selected, person('away', 50, 2), person('unknown', 0, 0)], view, ['selected']);
  expect(result.singles).toEqual([selected]);
  expect(result.groups).toEqual([]);
  expect(isMapPoint({lat: Infinity, lng: 127})).toBe(false);
});

test('same-location cases remain selectable beside the highlighted pin', () => {
  const people = [person('a'), person('b'), person('c')];
  const {singles, groups} = visibleCases(people, view, ['a']);
  expect(singles).toEqual([people[0]]);
  expect(groups[0].besideSelection).toBe(true);
  expect(groups[0].persons).toEqual(people.slice(1));
  expect(shouldListGroup(groups[0], 6)).toBe(true);
});

test('separates close cases on zoom and offers a list at high zoom', () => {
  const people = [person('a'), person('b', 37.561)];
  const group = visibleCases(people, view, []).groups[0];
  expect(shouldListGroup(group, 6)).toBe(false);
  expect(shouldListGroup(group, 17)).toBe(true);
  expect(visibleCases(people, {...view, zoom: 18}, []).singles).toHaveLength(2);
});

test('waits for bounds before mounting unselected pins', () => {
  expect(visibleCases([person('a'), person('b')], null, ['a']).singles).toEqual([person('a')]);
});
