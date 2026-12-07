import type { FilterState, MissingPerson, MissingPersonType } from '../../types';

export const allTypes: MissingPersonType[] = ['missing_child', 'runaway', 'disabled', 'dementia', 'facility', 'unknown'];
export const labels: Record<MissingPersonType, string> = {
  missing_child: '실종 아동', runaway: '가출인', disabled: '지적장애인',
  dementia: '치매환자', facility: '시설보호자', unknown: '신원불상',
};
export const periods: Record<FilterState['timeRange'], string> = {
  '24h': '24시간', '7d': '7일', '30d': '30일', '90d': '90일', '180d': '180일',
  '1y': '1년', '3y': '3년', '5y': '5년', all: '',
};

export function describeFilters(filters: FilterState) {
  const types = allTypes.every(type => filters.types.includes(type))
    ? '' : filters.types.map(type => labels[type]).join('·') || '선택한 유형 없음';
  return [filters.regions.join('·'), types, filters.timeRange === 'all' ? '' : '최근 ' + periods[filters.timeRange]]
    .filter(Boolean).join(' / ');
}

export function describeCompactFilters(filters: FilterState) {
  const region = filters.regions.length > 1 ? `지역 ${filters.regions.length}곳` : filters.regions[0];
  const types = allTypes.every(type => filters.types.includes(type)) ? '' : `유형 ${filters.types.length}개`;
  return [region, types, periods[filters.timeRange]].filter(Boolean).join(' · ');
}

const isPublic = (person: MissingPerson) =>
  person.status === 'active' && (!person.visibility || person.visibility.public);

export function resolveExploreCases(snapshot: MissingPerson[], filtered: MissingPerson[], personId: string | null, entryPersonId = personId) {
  // A direct link may bypass display filters, never the current public snapshot.
  const selected = snapshot.find(person => person.id === personId && isPublic(person));
  const matching = filtered.filter(isPublic);
  const exceptions = snapshot.filter(person =>
    (person.id === entryPersonId || person.id === personId) && isPublic(person)
    && !matching.some(item => item.id === person.id));
  return {persons: [...exceptions, ...matching], selected, outsideFilters: exceptions.length > 0};
}
