import type { MissingPerson } from '../types';

export const KOREA_BOUNDS = { west: 124.5, east: 132, south: 33, north: 38.7 };
export type MapViewport = google.maps.LatLngBoundsLiteral & { zoom: number };
type Point = google.maps.LatLngLiteral;

export function isMapPoint(point: Point) {
  return Number.isFinite(point.lat) && Number.isFinite(point.lng)
    && Math.abs(point.lat) <= 90 && Math.abs(point.lng) <= 180
    && (point.lat !== 0 || point.lng !== 0);
}

// Anchor bins to world pixels so panning does not rearrange neighbouring groups.
function cell(point: Point, zoom: number) {
  const scale = 256 * 2 ** Math.floor(zoom) / 64;
  const sin = Math.sin(Math.max(-85, Math.min(85, point.lat)) * Math.PI / 180);
  const x = (point.lng + 180) / 360;
  const y = 0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI);
  return Math.floor(x * scale) + '/' + Math.floor(y * scale);
}

export interface CaseGroup {
  key: string;
  persons: MissingPerson[];
  position: Point;
  besideSelection: boolean;
}

export function visibleCases(persons: MissingPerson[], view: MapViewport | null, selectedIds: (string | null)[]) {
  const singles: MissingPerson[] = [];
  const groups: CaseGroup[] = [];
  const buckets = new Map<string, MissingPerson[]>();
  const selectedCells = new Set<string>();
  for (const person of persons) {
    const point = person.location;
    if (selectedIds.includes(person.id)) {
      // Keep the selected detail mounted even when its pin leaves the viewport.
      singles.push(person);
      if (view && isMapPoint(point)) selectedCells.add(cell(point, view.zoom));
      continue;
    }
    if (!view || !isMapPoint(point)) continue;
    const { north, south, east, west } = view;
    const latPad = (north - south) * 0.15;
    const span = east >= west ? east - west : east + 360 - west;
    const offset = (point.lng - west + 360) % 360;
    if (point.lat < south - latPad || point.lat > north + latPad ||
        (offset > span * 1.15 && offset < 360 - span * 0.15)) continue;
    const key = cell(point, view.zoom);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(person);
    else buckets.set(key, [person]);
  }
  buckets.forEach((members, key) => {
    const besideSelection = selectedCells.has(key);
    if (members.length === 1 && !besideSelection) {
      singles.push(members[0]);
      return;
    }
    const sum = members.reduce((total, {location}) => ({
      lat: total.lat + location.lat, lng: total.lng + location.lng,
    }), {lat: 0, lng: 0});
    groups.push({key, persons: members, besideSelection,
      position: {lat: sum.lat / members.length, lng: sum.lng / members.length}});
  });
  return { singles, groups };
}

export function shouldListGroup(group: CaseGroup, zoom: number) {
  const first = group.persons[0].location;
  return zoom >= 17 || group.persons.every(({location}) =>
    location.lat === first.lat && location.lng === first.lng);
}
