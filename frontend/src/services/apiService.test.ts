// @ts-nocheck -- CRA's production compiler does not load Jest globals for colocated tests.
import { mapPublicPerson } from './public-person-mapper';

describe('public missing person mapping', () => {
  it('preserves current age and age at missing as separate public fields', () => {
    const person = mapPublicPerson({
      id: 'long-term-child-case',
      name: '테스트',
      age: 35,
      currentAge: 35,
      ageAtMissing: 16,
      type: 'missing_child',
      status: 'active',
      missingDate: '2007-01-07T00:00:00.000Z',
      location: {address: '서울특별시 중구'},
    }, 0);

    expect(person.currentAge).toBe(35);
    expect(person.ageAtMissing).toBe(16);
    expect(person.age).toBe(35);
  });
});
