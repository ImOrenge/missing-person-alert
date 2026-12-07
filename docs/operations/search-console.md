# 10단계 Google Search Console 연동

관리자 SEO 탭에서 Google 웹 검색 실적과 사이트 안의 행동을 함께 확인한다. 속성을 설정하지 않으면 자동 수집은 실행되지 않고 기존 사이트 지표는 계속 표시된다.

## 운영 연결

1. Google Cloud에서 Search Console API와 IAM Service Account Credentials API를 활성화한다.
2. 검색 실적 조회 전용 서비스 계정을 만들고 [Search Console 사용자 및 권한](https://support.google.com/webmasters/answer/7687615)에서 실제 등록된 속성에 해당 이메일의 조회 권한을 부여한다. 실적 조회와 URL 검사 모두 가능한지 확인한다.
3. 배포된 `api`와 `syncSearchConsole`의 실행 계정을 확인한다. 두 실행 계정이 전용 조회 계정에 대해 `iam.serviceAccounts.getAccessToken`을 사용할 수 있게 한다. 예를 들어 해당 계정에만 서비스 계정 토큰 생성자 역할을 부여할 수 있다. [단기 토큰 발급 문서](https://cloud.google.com/iam/docs/reference/credentials/rest/v1/projects.serviceAccounts/generateAccessToken)를 참고한다.
4. 기존 배포 환경의 `FUNCTIONS_RUNTIME_ENV`에 아래 두 줄을 추가한다. 실제 이메일로 교체하고 기존 운영 변수는 유지한다. 도메인 속성을 사용하는 경우 첫 줄의 값을 `sc-domain:missingalert.kr`로 바꾼다.

```dotenv
SEARCH_CONSOLE_SITE_URL=https://missingalert.kr/
SEARCH_CONSOLE_SERVICE_ACCOUNT=READER_ACCOUNT@PROJECT_ID.iam.gserviceaccount.com
```

5. [운영 배포 절차](firebase-release.md)로 API, 작업 함수, 예약 함수와 관리 화면을 함께 반영한다. 관리자 SEO에서 **전체 기간 동기화**를 실행한다. 마지막 성공 시각과 확정 종료일을 확인하고 같은 속성·기간·웹 검색 기준의 클릭 및 노출을 Google 화면과 대조한다. URL 검사에 `/missing`을 입력해 수집 상태도 확인한다.

키 파일이나 브라우저 토큰을 저장소에 넣지 않는다. 서버는 [읽기 전용 OAuth 범위](https://developers.google.com/webmaster-tools/v1/how-tos/authorizing)로 요청한다. 로컬 개발 시 위임 계정을 생략하려면 `webmasters.readonly` 범위를 갖춘 애플리케이션 기본 인증 정보가 필요하다. 운영 환경에서는 전용 계정을 통한 단기 토큰 방식을 권장한다.

## 날짜와 지표 해석

- [Search Analytics](https://developers.google.com/webmaster-tools/v1/searchanalytics/query)의 미국 태평양 시간 기준 확정 데이터 중 최근 1년 안에 실적이 있는 마지막 날짜를 종료일로 잡는다. 7일, 28일, 90일 각각을 직전 같은 길이의 기간과 비교한다. 데이터가 없는 날짜는 0건이며 노출이 없으면 순위가 비어 있다. 신규 속성이나 오래된 기간은 비교 대상 자료가 부족할 수 있다.
- 전체 실적은 페이지·검색어 필터가 없는 속성 합계다. 클릭률은 총 클릭을 총 노출로 나누고 평균 순위는 노출수로 가중한다. 도메인 속성의 전체 합계에는 다른 하위 도메인이 포함될 수 있다.
- 세부 목록은 대표 공개 경로와 허용된 일반 검색어만 남긴다. 지역 상세 경로는 시·도 합계에만 반영한다. Google이 일부 행을 생략할 수 있으며 세부 요청별로 최대 7,500행을 읽는다. 검색어는 최대 30개, 중복 후보는 최대 20개와 검색어당 5개 경로를 표시한다.
- 클릭률 개선 후보는 기간 내 노출 100회 이상, 클릭률 3% 미만인 페이지 중 노출 상위 20개다. 운영상 살펴볼 기준으로 정한 값이다. 같은 검색어로 두 개 이상 경로가 노출되면 검색 의도와 대표 페이지를 검토한다. 자동 리디렉션이나 삭제는 수행하지 않는다.
- 지역 조회와 알림 설정은 같은 달력 날짜의 한국 시간 집계다. 시·도별 푸시 설정을 새로 켠 횟수는 배포 이후부터 기록한다. 재활성화는 다시 세며 변경 없는 재저장은 제외한다. 과거 미수집 구간도 0으로 보일 수 있다. 사용자별 유입과 구독을 연결하지 않으므로 전환율, 고유 구독자 수 또는 실제 발송 건수로 해석하지 않는다.

## 색인 및 공개 종료 점검

[URL 검사](https://developers.google.com/webmaster-tools/v1/urlInspection.index/inspect)는 관리자가 입력한 공개 경로를 Google에 전송한다. Google에 저장된 마지막 색인 상태와 현재 서비스 공개 상태를 구분해 표시한다. 실제 검색 결과 노출 또는 실시간 크롤링을 보장하지 않는다. 공개 종료 경고가 나오면 기존 철회 점검에서 페이지·사진 접근 차단을 확인하고 필요한 경우 Google에서 삭제를 요청한다. 전체 사건을 일괄 검사하거나 자동 삭제하지 않는다.

실적 보고서에 개별 사건 URL, 원본 검색어 목록, 인증 토큰을 보관하지 않는다. 개별 URL 검사 결과도 Firestore에 저장하지 않는다. 검사는 전체 관리자 합산 분당 20회로 제한한다.

## 장애 대응 및 검증

매일 한국 시간 17시 20분에 `scheduleSearchConsole`이 요청을 등록한다. 수동 실행과 동일하게 `syncSearchConsole`이 처리한다. 실적 수집은 한 번에 최대 37회 요청한다. Firestore의 `searchConsole/current`와 하위 `periods`에는 작업 상태와 최신 성공 보고서만 유지한다. 수집 실패 시 같은 속성의 직전 성공 자료를 유지한다. 속성이 바뀌면 이전 자료를 표시하지 않는다.

- 인증 오류는 실행 계정, 단기 토큰 권한과 API 활성화를 확인한다. 속성 권한 오류는 등록된 속성 형식과 조회 계정 이메일을 확인한다.
- 실행 중 중복 요청은 합치며 직전 요청 후 1분 동안 재실행을 제한한다. 작업이 12분 이상 끝나지 않으면 트리거와 함수 로그를 확인한 뒤 다시 실행한다.
- 비활성화하려면 속성 설정을 제거하고 다시 배포한다. 이미 저장된 집계는 자동 삭제되지 않는다.

```sh
npm --prefix functions run build
node --test functions/lib/searchConsole/google.test.js functions/lib/searchConsole/analytics.test.js
npx firebase emulators:exec --project demo-missingalert --only firestore "node scripts/check-search-console-emulator.cjs"
npm --prefix frontend run build
node frontend/scripts/check-search-console.cjs
npm --prefix frontend test -- --watchAll=false --runInBand --runTestsByPath src/features/admin/seo/SearchConsolePanel.test.tsx src/features/admin/seo/SeoMetricsTab.test.tsx
```

로컬 검사는 Google 응답을 대체한다. 실제 속성 접근과 예약 실행은 운영 연결 후 별도로 확인한다.
