# 8단계 공개 검색 운영 안내

## 검색 기준

홈과 지역별 공개 명단에서 통합 검색과 상세 검색으로 이동할 수 있다. 시·군·구 명단에서 이동하면 해당 지역을 유지한다.

- 통합 검색은 검색어나 지역 중 하나를 두 글자 이상 입력한다. 예를 들어 가상 이름 ‘김예시’는 ‘김 예 시’, ‘ㄱㅇㅅ’, ‘예시’로 찾을 수 있다. ‘서울 ㄱㅇㅅ’처럼 여러 단서를 함께 입력하면 모두 일치해야 한다.
- 관련도는 이름 완전 일치, 초성 완전 일치, 이름 앞부분과 부분 일치 등을 구분한다. 지역과 인상착의도 반영한다. Algolia를 사용하는 환경에서는 관련도 동점 순서에만 외부 순위를 반영한다.
- 날짜순은 공식 사건의 실종일과 승인 제보·뉴스의 게시일을 한국 날짜로 비교한다. 뉴스의 지역은 기사 문구에서 찾으므로 실제 발생 지역과 다를 수 있다.
- 상세 검색은 공식 사건만 대상으로 한다. 실종 기간의 양 끝 날짜를 포함하고 날짜가 없는 사건은 기간 검색에서 제외한다. 연령대는 현재 나이를 우선하며 값이 없으면 제공된 나이를 쓴다.
- 색상·소지품은 공개 설명에서 식별한 단서다. 기재가 없거나 표현이 다르면 빠질 수 있다. 결과가 없으면 조건을 하나씩 해제하거나 인접 지역을 확인한다. 검색만으로 종결 여부를 판단할 수 없다.

## 공개 범위와 장애 대응

공식 사건은 공개 대상 전체를 400건씩 읽어 두 검색에서 같은 목록을 사용한다. 동기화·공개 변경 시각으로 캐시를 갱신한다. 반환 직전에 해당 페이지의 사건과 제보, 제보가 연결된 사건의 공개 상태를 재확인한다. 자동완성에도 같은 검사를 적용한다. 공개가 바뀌는 동안에는 총건수와 페이지 위치가 일시적으로 달라질 수 있다.

승인 제보는 기능이 켜진 경우 공개 후보 최대 1,000건, 뉴스는 최근 최대 250건을 검사한다. 두 자료는 최대 1분간 캐시한다. 자료 범위가 제한되면 `capped`, 일부 자료를 읽지 못하면 `unavailableSources`로 표시한다. 특정 탭 자체를 읽지 못하면 오류를 반환한다.

## 회귀 검사

저장소 루트에서 실행한다. 브라우저 검사는 프런트엔드 빌드 후 실행한다.

```sh
npm run portal:browser:check
node --test functions/lib/search/official-cases.test.js functions/lib/search/unified-search.test.js
node scripts/check-reporting-contract.mjs
node scripts/check-firestore-read-budget.mjs
npm --prefix frontend test -- --watchAll=false --runInBand --runTestsByPath src/features/search/SearchPage.test.js src/features/search/OfficialCaseFinder.test.js
npm --prefix frontend run build
npm run seo:landings
npx playwright test --config playwright.design.config.js --grep "unified search at"
```

API 회귀 검사는 로컬 Express와 모의 Firestore를 사용한다. 브라우저 검사는 가상 사건으로 수행한다. 배포 후에는 실제 기능 설정, 동기화 직후의 검색 반영과 외부 검색 연동을 별도로 확인한다.
