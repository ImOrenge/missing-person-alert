# MissingAlert 운영 배포와 장애 대응

## 최초 전환

운영 대상은 Firebase 프로젝트 `missing-person-alram`과 `https://missingalert.kr`이다. 처음 전환하기 전 이전 정상 커밋과 Firebase Hosting 릴리스, 운영 환경 설정, Functions 리비전을 기록한다. 자동 배포에는 저장소에 포함된 파일만 들어가므로 새 소스와 테스트, 잠금 파일이 모두 커밋되었는지 확인한다.

GitHub의 **Settings → Environments → production**에서 배포 브랜치를 `main`으로 제한한다. Google Cloud Workload Identity Federation에서 이 저장소의 운영 워크플로만 배포 계정을 사용할 수 있게 제한한다. GitHub OIDC로 단기 인증을 발급하며 서비스 계정 개인 키를 등록할 필요가 없다.

| production 설정 | 종류 | 내용 |
| --- | --- | --- |
| `GCP_WORKLOAD_IDENTITY_PROVIDER` | 변수 | Google Cloud의 Workload Identity 제공자 전체 리소스 이름 |
| `GCP_DEPLOY_SERVICE_ACCOUNT` | 변수 | 배포 전용 서비스 계정 이메일 |
| `FUNCTIONS_RUNTIME_ENV` | 비밀 값 | 운영 `functions/.env` 전체를 여러 줄 그대로 등록한다. |

배포 전 검사는 `CONTACT_KMS_KEY_NAME`의 전체 경로와 `NOTIFICATION_DELIVERY_ENABLED`의 명시적 참·거짓 값을 확인한다. 알림 설정은 기존 운영값을 유지한다. `SEARCH_CONSOLE_SITE_URL=sc-domain:missingalert.kr`과 `SEARCH_CONSOLE_SERVICE_ACCOUNT=missingalert-search-reader@missing-person-alram.iam.gserviceaccount.com`도 필수다. 속성 또는 계정을 변경할 때는 배포 검사와 테스트를 함께 갱신한다.

배포 계정에는 해당 프로젝트의 Hosting 릴리스 조회·생성, Functions 배포와 필요한 런타임 계정 사용, Scheduler, Cloud Tasks 및 Eventarc 트리거 관리, Firestore·Storage 보안 규칙 게시 권한이 필요하다. 프로젝트 설정에 따라 Cloud Build, Artifact Registry와 기존 Secret Manager 참조 권한도 확인한다. API 인증키 등 `defineSecret` 값은 Firebase Secret Manager에서 관리한다. CLI가 읽은 dotenv 파일은 Functions 소스 압축에서 제외한다. 운영 로그에 비밀값을 출력하거나 저장소에 dotenv 파일을 추가하지 않는다.

저장소 Actions 비밀 값에 공개 빌드 설정 11개를 등록한다. 각 이름에는 아래 접미사 앞에 `REACT_APP_`을 붙인다.

- 주소와 지도에는 `API_URL`, `GOOGLE_MAPS_API_KEY`, `MAP_ID`를 사용한다.
- reCAPTCHA에는 `RECAPTCHA_SITE_KEY`를 사용한다.
- Firebase에는 `FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`, `FIREBASE_VAPID_KEY`를 사용한다.

이 값들은 브라우저에 공개될 수 있으므로 서버 비밀 값은 넣지 않는다. 동일 저장소 PR은 읽기 권한으로 검사와 빌드만 수행한다. PR과 운영 모두 소스 맵 생성을 끈다.

## 배포 흐름

1. `main` 푸시 또는 GitHub Actions의 **Release MissingAlert → Run workflow**로 시작한다. 진행 중인 배포를 중단하지 않으며 이전 커밋의 재실행은 배포 직전 차단한다.
2. Node 22와 Java 21에서 잠금 파일로 설치하고 SEO 계약, KPI, 운영 복구 로직, Functions 내보내기, 동기화, 종결 사례, Firestore·Storage 규칙과 프런트엔드 검사를 실행한다. 빌드한 HTML과 React 진입 파일도 확인한다.
3. 현재 Hosting 버전을 Actions 요약에 기록하고 `scripts/production-release.mjs`의 명시된 함수 목록만 배포한다. 종결 이벤트가 이전 알림 처리기에 전달되는 상황을 줄이기 위해 대상 선정과 발송 작업 함수를 먼저 배포한다. 그다음 API, 공유, 수집, 동기화 감시, 종결 정책, 검색 색인 동기화, 만료 지표 정리 함수를 배포한다. 신규 함수가 생기면 목록과 검사를 함께 갱신한다.
4. Hosting 게시 전에 Firestore·Storage 규칙을 배포한다. 인덱스와 기타 함수는 이 배포에 포함되지 않는다. 보안 규칙 변경은 함께 배포되는 전체 `firestore.rules`와 `storage.rules`를 검토한다. Storage에서 Firestore를 처음 참조하는 프로젝트는 두 서비스 간 읽기 권한도 확인한다. 이전 앱에서는 갱신 전까지 직접 읽기나 접속 통계 기록이 거부될 수 있다.
5. 같은 커밋의 Hosting을 게시하고 공개 URL을 최대 네 번 확인한다. 홈과 주요 경로의 초기 HTML, 대표 URL, 색인 허용 여부, 홈 캐시, React 진입 파일 일치와 정적 자산, 리디렉션, 사이트맵, 없는 사건의 404·색인 제외, 동기화 API를 검사한다.


## 장애 감지

공개 사진은 API가 사건 상태와 공개 중단 여부를 변환 전후에 확인한 뒤 전송한다. 안전Dream 다운로드가 시간 초과 등 일시적인 오류로 실패하면 같은 서울 리전의 별도 함수 `officialPhotoSource`에 사건 ID를 전달해 한 번 더 시도한다. 성공한 경우 해당 API 인스턴스는 1분간 보조 경로를 우선 사용한다. 사진을 따로 저장하지 않는다. 보조 함수는 Hosting에서 연결하지 않으며 API 런타임 서비스 계정에 호출 권한을 부여한다. 프로젝트나 런타임 계정을 변경할 때는 `functions/src/officialPhotoSource.ts`의 프로젝트 번호, 호출 주소 및 권한을 함께 확인한다.

정기 점검은 명단의 사진을 최대 3건까지 순서대로 요청해 캐시되지 않는 JPEG 응답을 확인한다. 모두 실패하면 API의 `Case photo unavailable` 처리 단계와 보조 함수 상태를 확인한다. 로그와 공개 CI 출력에는 사건 번호나 사진 주소를 남기지 않는다. 종결된 사건은 일반·공유 사진 경로 모두에서 410을 반환해야 한다.

**Check public routes and sync**는 매시간 23분에 운영 URL을 읽기 전용으로 검사한다. GitHub 예약 실행은 지연될 수 있다. 즉시 재검사는 **Run workflow** 또는 의존성 설치 후 `node scripts/production-release.mjs monitor`로 실행한다. 기본 브랜치 기준의 제목을 비교하므로 배포 지연 시에도 차이가 보고될 수 있다.

수집 지연·부분 수집·실패·확인 불가는 배포 검사에서는 경고로 기록하고 정기 검사에서는 실패로 표시한다. [공식 자료 장애 대응](official-sync-health.md), 관리자 동기화 화면과 Cloud Logging의 `official_sync_incident`, `official_sync_healthy`를 확인한다. GitHub Actions 실패 알림 수신은 운영자 계정의 알림 설정을 확인한다. 외부 메신저나 이메일 수신처는 별도로 등록하지 않는다.

## 실패 시 복구

- 사전 검사 실패 시 운영 변경이 없다. 실패한 검사와 누락된 환경 설정을 수정하고 최신 main을 다시 실행한다.
- Functions 배포는 일부만 성공할 수 있다. Firebase 콘솔의 함수별 리비전과 Scheduler 상태를 확인하고 호환되는 수정 커밋을 재배포한다. 기존 정상 코드가 필요하면 해당 변경을 검토해 main에서 되돌리고 같은 흐름으로 배포한다.
- Hosting 게시 또는 공개 검사가 실패하면 현재 릴리스 메시지가 이번 실행과 일치할 때만 직전 Hosting 버전으로 복원하고 버전 ID를 재확인한다. 복원 후에도 실행은 실패로 남는다. 다른 운영자의 게시, 실행 취소, 인증 장애, 보존 기간 만료 또는 콘솔 동시 변경 시 수동 확인이 필요하다.
- 수동 복구는 Firebase Hosting 콘솔의 이전 정상 릴리스 또는 아래 명령을 사용한다. `VERSION_ID`를 실행 요약의 실제 값으로 바꾸고 다른 정상 배포가 진행 중인지 확인한다.

```sh
npx firebase hosting:clone missing-person-alram@VERSION_ID missing-person-alram:live --project missing-person-alram
```

- Hosting 복원은 Functions, Scheduler, 데이터, 보안 규칙을 되돌리지 않는다. 규칙 게시 실패 시 Hosting 게시를 중단한다. 두 규칙의 실제 게시 상태를 각각 확인하고 기존 공개 읽기 경로가 남아 있다면 제한을 우선 복구한 뒤 재배포한다. 전체 복구가 필요하면 이전 Hosting과 호환되는 서버 코드를 확인하고 개인정보 보호 제한을 유지한다.
- 복구 후 공개 URL과 종결 사건 비노출, 동기화 이력, 로그인·제보·알림 저장을 확인한다. 이전 버전 복구 시 새 검사와의 의도된 차이는 이전 정상 버전의 기준과 비교한다.

## Search Console 연동

[운영 연결과 검증 절차](search-console.md)에 따라 기존 런타임 설정에 속성과 조회 계정을 추가한다. 운영 연결 설정이 누락되면 자동 배포가 중단된다.
