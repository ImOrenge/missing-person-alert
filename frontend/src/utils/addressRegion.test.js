import {addressRegion} from './addressRegion';

it.each([
  ['대한민국 서울 강남구', '서울특별시'],
  ['  강원도 춘천시', '강원특별자치도'],
  ['전북특별자치도 전주시', '전북특별자치도'],
  ['부산 해운대구', '부산광역시'],
  [undefined, '지역 미상'],
])('matches the map region selector for %s', (address, expected) => {
  expect(addressRegion(address)).toBe(expected);
});
