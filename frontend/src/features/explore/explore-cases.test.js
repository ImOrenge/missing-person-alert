import {allTypes, describeCompactFilters, describeFilters, resolveExploreCases} from './explore-cases';

const current = {id:'current', status:'active'};
const older = {id:'older', status:'active', visibility:{public:true}};

it('includes a directly requested public case outside the default date or type filter exactly once', () => {
  const result = resolveExploreCases([current,older], [current], older.id);
  expect(result).toEqual({persons:[older,current],selected:older,outsideFilters:true});
  expect(resolveExploreCases([current,older],[current,older],older.id).persons).toEqual([current,older]);
  expect(resolveExploreCases([current,older],[current],current.id,older.id).persons).toEqual([older,current]);
});

it.each([{...older,status:'found'}, {...older,visibility:{public:false}}])('does not restore a withdrawn case from a URL', withdrawn => {
  expect(resolveExploreCases([withdrawn],[withdrawn],older.id)).toEqual({persons:[],selected:undefined,outsideFilters:false});
  expect(resolveExploreCases([],[],older.id).selected).toBeUndefined();
});

it('describes active filters and hides the notice after clearing them', () => {
  expect(describeFilters({regions:['서울'],types:['missing_child'],timeRange:'30d'})).toBe('서울 / 실종 아동 / 최근 30일');
  expect(describeFilters({regions:[],types:allTypes,timeRange:'all'})).toBe('');
});

it('keeps the period and type count visible in narrow filter summaries', () => {
  expect(describeCompactFilters({regions:[],types:allTypes.slice(0,3),timeRange:'30d'})).toBe('유형 3개 · 30일');
  expect(describeCompactFilters({regions:['부산광역시'],types:allTypes,timeRange:'all'})).toBe('부산광역시');
  expect(describeCompactFilters({regions:['서울','부산'],types:allTypes,timeRange:'1y'})).toBe('지역 2곳 · 1년');
  expect(describeCompactFilters({regions:[],types:allTypes,timeRange:'all'})).toBe('');
});
