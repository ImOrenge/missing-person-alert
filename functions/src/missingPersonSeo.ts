import {missingInstant} from "./caseDates";
import type {Focus} from "./focusedCollections";
import {photoPath, publicCase} from "./publicEligibility";
import {shareHistoryScript} from "./shareHistoryScript";
import {renderWidget} from "./displayWidget";
import {
  PublicCaseCollaborationPreview,
  PublicCollaborationItem,
  PublicVerifiedSightingDto,
} from "./community/contracts";
import {renderPublicPortalDocument} from "./publicPortalShell";

const DEFAULT_SITE_ORIGIN = "https://missingalert.kr";
const SAFE182_OPEN_API_TERMS_URL = "https://www.safe182.go.kr/home/api/provision.do";

export const PUBLIC_SITE_ORIGIN = (process.env.PUBLIC_SITE_ORIGIN || DEFAULT_SITE_ORIGIN).replace(/\/+$/, "");

type TimestampLike = {toDate?: () => Date; seconds?: number};

export interface PublicMissingPerson {
  id: string;
  name: string;
  age: number | null;
  ageAtMissing: number | null;
  gender: string;
  address: string;
  missingDate: string | null;
  description: string;
  type: string;
  photo: string | null;
  height: number | null;
  clothes: string;
  updatedAt: Date | null;
}

export interface PublicRegion {slug: string; name: string; aliases: string[]}

export interface PublicSubRegionCandidate {
  regionSlug: string;
  regionName: string;
  name: string;
  slug: string;
  persons: PublicMissingPerson[];
}

export interface PublicMissingType {
  slug: string;
  name: string;
  types: string[];
  title: string;
  description: string;
  eyebrow: string;
}

export interface PublicGuide {
  sources?: MissingPersonCollectionLink[];
  action?: "report" | "register";
  reviewed: string;
  slug: string;
  title: string;
  description: string;
  heading: string;
  intro: string;
  steps: string[];
  cautions: string[];
  relatedLinks: MissingPersonCollectionLink[];
}

export const PUBLIC_REGIONS: PublicRegion[] = [
  {slug: "seoul", name: "서울특별시", aliases: ["서울특별시", "서울"]},
  {slug: "busan", name: "부산광역시", aliases: ["부산광역시", "부산"]},
  {slug: "daegu", name: "대구광역시", aliases: ["대구광역시", "대구"]},
  {slug: "incheon", name: "인천광역시", aliases: ["인천광역시", "인천"]},
  {slug: "gwangju", name: "광주광역시", aliases: ["광주광역시", "광주"]},
  {slug: "daejeon", name: "대전광역시", aliases: ["대전광역시", "대전"]},
  {slug: "ulsan", name: "울산광역시", aliases: ["울산광역시", "울산"]},
  {slug: "sejong", name: "세종특별자치시", aliases: ["세종특별자치시", "세종"]},
  {slug: "gyeonggi", name: "경기도", aliases: ["경기도", "경기"]},
  {slug: "gangwon", name: "강원특별자치도", aliases: ["강원특별자치도", "강원도", "강원"]},
  {slug: "chungbuk", name: "충청북도", aliases: ["충청북도", "충북"]},
  {slug: "chungnam", name: "충청남도", aliases: ["충청남도", "충남"]},
  {slug: "jeonbuk", name: "전북특별자치도", aliases: ["전북특별자치도", "전라북도", "전북"]},
  {slug: "jeonnam", name: "전라남도", aliases: ["전라남도", "전남"]},
  {slug: "gyeongbuk", name: "경상북도", aliases: ["경상북도", "경북"]},
  {slug: "gyeongnam", name: "경상남도", aliases: ["경상남도", "경남"]},
  {slug: "jeju", name: "제주특별자치도", aliases: ["제주특별자치도", "제주도", "제주"]},
];

export const PUBLIC_MISSING_TYPES: PublicMissingType[] = [
  {
    slug: "child",
    name: "실종아동",
    types: ["missing_child"],
    title: "전국 실종아동 명단·사진 및 실종아동 찾기",
    description: "경찰청 안전Dream에서 현재 공개 수색 중인 실종아동 정보를 조회하고 사진, 인상착의, 실종 지역과 날짜를 확인하세요.",
    eyebrow: "실종아동 공개 수색 정보",
  },
  {
    slug: "dementia",
    name: "치매환자 실종",
    types: ["dementia"],
    title: "치매환자 실종 현황·전국 공개 수색 명단",
    description: "경찰청 안전Dream에서 치매환자로 분류해 현재 공개 수색 중인 실종 정보를 조회하고 실종 발생 지역과 인상착의를 확인하세요.",
    eyebrow: "치매환자 공개 수색 정보",
  },
  {
    slug: "disability",
    name: "장애인 실종",
    types: ["disabled"],
    title: "장애인 실종 현황·전국 공개 수색 명단",
    description: "경찰청 안전Dream에서 장애인으로 분류해 현재 공개 수색 중인 실종 정보를 조회하고 사진, 인상착의와 실종 발생 지역을 확인하세요.",
    eyebrow: "장애인 공개 수색 정보",
  },
];

export const PUBLIC_GUIDES: PublicGuide[] = [
  {
    slug: "missing-report",
    reviewed: "2026-12-07",
    title: "실종신고 방법·신고 내역 조회와 112·182 안내 | MissingAlert",
    description: "실종 발생 시 112·182 신고, 최근 사진과 발생 정보를 준비하는 순서, 안전Dream 신고 확인 방법을 안내합니다.",
    heading: "실종 신고 방법과 신고 후 확인",
    intro: "실종 발생 시에는 기다리지 말고 경찰에 신속히 알리는 것이 우선입니다. 긴급 출동이 필요한 상황은 112, 실종아동등 신고·상담은 국번 없이 182를 이용하세요.",
    steps: ["긴급한 위험이나 즉시 출동이 필요하면 112에 신고합니다.", "국번 없이 182에 실종 사실을 알리고 담당 경찰관의 안내를 따릅니다.", "최근 사진, 발생 시각·장소, 옷차림과 신체 특징을 준비해 가까운 경찰관서에 제출합니다.", "안전Dream 홈페이지의 ‘나의 신고내역’에서 본인 확인 후 접수 내용을 조회합니다. 공개 명단에 보이지 않아도 신고가 접수됐을 수 있으므로 담당 경찰관에게 확인하세요."],
    cautions: ["신고를 미루며 가족끼리만 장시간 찾지 마세요.", "주민등록번호·연락처·정확한 사적 동선은 공개 게시물에 올리지 마세요."],
    relatedLinks: [{href: "/guide/missing-adult", label: "성인 실종 신고"}, {href: "/guide/missing-elderly", label: "고령자 실종 대응"}, {href: "/guide/missing-prevention", label: "가족과 준비하는 실종 예방"}, {href: "/missing", label: "현재 실종자 조회"}, {href: "/missing/recent", label: "최근 실종자 현황"}, {href: "/missing/type/child", label: "실종아동 공개정보"}, {href: "/missing/type/dementia", label: "치매환자 실종 현황"}, {href: "/missing/type/disability", label: "장애인 실종 현황"}],
  },
  {
    slug: "missing-alert-message",
    reviewed: "2026-12-07",
    title: "실종경보문자 다시 확인하기·실종자 조회와 목격 제보 | MissingAlert",
    description: "받은 실종문자를 다시 찾고 이름과 지역으로 경찰청 공개 수색 정보를 조회하는 방법, 종결 여부 확인과 목격 제보 절차를 안내합니다.",
    heading: "실종경보문자를 받았을 때 확인할 것",
    intro: "실종경보문자는 공개된 사진, 인상착의와 발생 지역을 시민에게 알리는 수색 정보입니다. 기억에 의존해 단정하지 말고 공식 공개정보와 현재 상황을 함께 확인하세요.",
    steps: ["휴대전화의 재난문자 수신 내역이나 남아 있는 알림에서 보낸 기관과 수신 시각을 확인합니다. 메뉴와 보관 여부는 기기마다 다릅니다. MissingAlert는 경보문자 발송 이력을 제공하지 않습니다.", "문자가 사라졌다면 실종자 검색이나 경찰청 안전Dream에서 이름과 발생 지역으로 찾고 날짜·사진·인상착의를 대조합니다.", "목록에서 사라졌다는 이유만으로 발견이나 종결을 단정하지 마세요. 후속 안내를 확인하고 필요하면 담당 경찰관이나 182에 문의합니다. 종결이 확인되면 공유한 사진과 게시물을 내립니다.", "비슷한 사람을 목격했다면 현재 위치, 이동 방향, 옷차림과 목격 시각을 기록합니다.", "긴급하면 112, 실종 제보는 182 또는 문자 수신번호 #0182로 알립니다.", "공유할 때는 공식 상세 URL만 사용하고 임의로 개인정보를 덧붙이지 않습니다."],
    cautions: ["대상자에게 무리하게 접근하거나 뒤쫓지 마세요.", "확인되지 않은 신원 추정이나 가족 정보를 온라인에 확산하지 마세요."],
    relatedLinks: [{href: "/search", label: "이름·지역으로 실종자 검색"}, {href: "/missing/recent", label: "최근 공개 정보 확인"}, {href: "/map", label: "전국 지도 확인"}, {href: "/missing/type/child", label: "실종아동 공개정보"}, {href: "/missing/type/dementia", label: "치매환자 실종 현황"}, {href: "/missing/type/disability", label: "장애인 실종 현황"}],
  },
  {
    slug: "missing-child-response",
    reviewed: "2026-08-25",
    title: "아이가 실종됐을 때 즉시 해야 할 일",
    description: "아동 실종 발생 직후 182 신고, 경찰관서 사진 제출, 발생 장소·옷차림 정리 순서를 안내합니다.",
    heading: "아이가 실종됐을 때 즉시 해야 할 일",
    intro: "경찰청 안전Dream은 빠른 초기 조치와 지체 없는 신고를 안내합니다. 국번 없이 182에 신고하고 담당 경찰관의 요청에 협조하세요.",
    steps: ["국번 없이 182 또는 긴급 상황이면 112에 즉시 신고합니다.", "아이의 최근 사진을 가까운 경찰서에 신속히 제출합니다.", "마지막으로 확인한 시각·장소, 옷차림, 이동 가능 장소를 정확히 정리합니다.", "경찰 수색과 정보 공개 범위에 관한 안내를 따릅니다."],
    cautions: ["초기 신고를 늦추지 마세요.", "아동의 민감한 개인정보를 공개 커뮤니티에 과도하게 게시하지 마세요."],
    relatedLinks: [{href: "/guide/fingerprint-registration", label: "지문등 사전등록 방법"}, {href: "/guide/missing-prevention", label: "외출 전 실종 예방"}, {href: "/missing/type/child", label: "실종아동 공개정보"}, {href: "/missing", label: "전국 실종자 조회"}],
  },
  {
    slug: "dementia-missing-response",
    reviewed: "2026-08-25",
    title: "치매환자 실종 시 신고와 대응 방법",
    description: "치매환자 실종 시 112·182 신고, 최근 사진·옷차림·마지막 위치 준비와 안전한 정보 공유 원칙을 안내합니다.",
    heading: "치매환자가 실종됐을 때 대응 순서",
    intro: "치매환자는 안전Dream의 실종아동등 신고·사전등록 대상에 포함됩니다. 실종을 확인하면 신속히 112·182로 신고하고 경찰 안내를 따르세요.",
    steps: ["긴급 출동이 필요하면 112, 실종 신고·상담은 182로 연락합니다.", "최근 사진, 옷차림, 보행 특성, 마지막 확인 시각과 위치를 정리합니다.", "자주 가던 장소와 이동 수단을 경찰에 알립니다.", "발견 전에는 공식 공개정보 링크를 중심으로 공유하고, 발견·종결 후에는 게시물을 내립니다."],
    cautions: ["보호자의 연락처나 환자의 상세 의료정보를 공개 게시물에 적지 마세요.", "혼자 장거리 수색을 계속하며 경찰 신고를 미루지 마세요."],
    relatedLinks: [{href: "/guide/fingerprint-registration", label: "지문등 사전등록 방법"}, {href: "/guide/missing-elderly", label: "고령자 실종 대응"}, {href: "/missing/type/dementia", label: "치매환자 실종 현황"}, {href: "/missing/recent", label: "최근 실종자 현황"}],
  },
  {
    slug: "report-sighting",
    reviewed: "2026-08-25",
    title: "실종자 목격 제보 방법 | 위치·시간·이동 방향",
    description: "실종자로 보이는 사람을 목격했을 때 안전을 지키며 위치·시간·이동 방향을 112·182·#0182로 제보하는 방법입니다.",
    heading: "실종자를 목격했을 때 제보하는 방법",
    intro: "목격 제보는 빠르고 구체적일수록 도움이 됩니다. 본인의 안전을 우선하고, 긴급하면 112, 실종 제보는 182 또는 #0182를 이용하세요.",
    steps: ["현재 위치와 목격 시각을 먼저 확인합니다.", "이동 방향, 옷차림, 동행자·이동 수단 등 눈으로 확인한 사실만 기록합니다.", "긴급하면 112, 실종 제보는 182 또는 문자 #0182로 알립니다.", "MissingAlert 온라인 제보를 이용할 때도 연락처나 정확한 개인 위치는 공개 글에 쓰지 않습니다."],
    cautions: ["대상자를 붙잡거나 위험한 상황에 개입하지 마세요.", "사진 촬영·온라인 확산보다 경찰 제보를 우선하고, 추측을 사실처럼 쓰지 마세요."],
    relatedLinks: [{href: "/missing", label: "현재 실종자 조회"}, {href: "/reports/new", label: "안전한 온라인 제보"}, {href: "/missing/type/child", label: "실종아동 공개정보"}, {href: "/missing/type/dementia", label: "치매환자 실종 현황"}, {href: "/missing/type/disability", label: "장애인 실종 현황"}],
  },
  {
    slug: "missing-adult", reviewed: "2026-12-07", action: "report",
    title: "성인 실종 신고 방법과 경찰에 전달할 정보 | MissingAlert",
    heading: "성인 가족이나 지인의 연락이 끊겼을 때",
    description: "성인의 안전이 걱정될 때 경찰에 알릴 위험 신호, 마지막 연락과 목격 정보, 신고 후 추가 정보를 전달하는 방법을 안내합니다.",
    intro: "평소와 다른 상황에서 연락이 끊기고 안전이 걱정된다면 경찰에 바로 알리세요. 사고가 의심되거나 긴급한 도움이 필요하면 112로 신고하세요.",
    steps: [
      "성명과 나이, 연락이 끊긴 경위, 지금 위험하다고 생각하는 이유를 먼저 말합니다. 사진이나 자료가 다 모일 때까지 신고를 미루지 마세요.",
      "마지막 통화 시각과 직접 모습을 본 시각을 구분합니다. 마지막으로 확인한 장소와 예정된 목적지가 다르면 각각 알려 주세요.",
      "최근 사진, 당시 옷차림과 소지품, 이용했을 수 있는 교통수단을 정리합니다. 확인된 사실과 추정은 구분해서 경찰에 전합니다.",
      "신고 후에는 담당 경찰관에게 추가 제보를 전달할 방법을 확인합니다. 당사자와 연락이 닿거나 안전이 확인되면 바로 알립니다.",
    ],
    cautions: [
      "공개 명단에서 찾을 수 없어도 접수 여부나 안전 여부를 판단할 수 없습니다. 진행 상황은 담당 경찰관에게 문의하세요.",
      "성인의 사생활을 존중하세요. 개인 메시지, 집 주소, 전화번호나 확인되지 않은 목격 위치를 온라인에 올리지 마세요.",
    ],
    sources: [{href: "https://minwon24.police.go.kr/cvlcpt/cvlcptGdInfo.do?cvlcptId=MW-078", label: "경찰민원24 신고 후 접수증이 필요할 때"}],
    relatedLinks: [
      {href: "/guide/missing-report", label: "실종 신고와 접수 확인"},
      {href: "/guide/report-sighting", label: "목격한 내용을 제보하는 방법"},
      {href: "/missing/long-term", label: "장기 실종자 공개 명단"},
      {href: "/missing/type/disability", label: "장애인 실종 현황"},
    ],
  },
  {
    slug: "missing-elderly", reviewed: "2026-12-07", action: "report",
    title: "고령자 실종 신고와 가족·이웃의 대응 방법 | MissingAlert",
    heading: "어르신이 돌아오지 않을 때",
    description: "어르신이 실종됐을 때 이동과 의사소통에 필요한 단서, 가족과 이웃이 나눌 역할, 발견 후 경찰에 알릴 내용을 확인하세요.",
    intro: "어르신이 길을 잃었거나 안전이 우려되면 즉시 112로 신고하세요. 치매 진단 여부를 몰라도 평소와 다른 점과 마지막으로 확인한 상황을 설명할 수 있습니다.",
    steps: [
      "경찰에 마지막 목격 시각과 장소, 당시 옷과 신발, 지팡이·보행기 사용 여부를 알려 주세요. 추위나 더위에 노출됐을 가능성 등 급한 사정을 먼저 설명합니다.",
      "평소 걷는 속도, 잘 들리는 쪽이나 익숙한 호칭 등 의사소통에 도움이 되는 점을 전합니다. 건강과 관련된 민감한 내용은 경찰에 직접 알립니다.",
      "자주 가는 시장, 경로당, 예전 거주지, 버스 노선처럼 이동 단서가 될 만한 곳을 정리합니다. 가족 중 한 명은 경찰과 연락을 유지하고 집으로 돌아오는지도 확인합니다.",
      "이웃에게는 목격 시 시각과 위치를 경찰에 알려 달라고 요청합니다. 어르신을 찾으면 안전을 확인하고 신고한 경찰에 바로 알린 뒤 공유한 글을 정리합니다.",
    ],
    cautions: [
      "비슷한 분을 보고 신원을 단정하거나 억지로 이동시키지 마세요. 도움이 필요해 보이면 안전한 거리에서 말을 걸고 경찰의 안내를 따르세요.",
      "나이만으로 치매 여부를 추정하지 마세요. 진단서나 일상 동선을 공개 대화방에 공유하지 마세요.",
    ],
    sources: [{href: "https://www.nid.or.kr/", label: "중앙치매센터 지역 치매안심센터 찾기"}],
    relatedLinks: [
      {href: "/missing/elderly", label: "고령 실종자 공개 명단"},
      {href: "/guide/dementia-missing-response", label: "치매환자 실종 시 대응"},
      {href: "/missing/type/dementia", label: "치매환자 실종 현황"},
      {href: "/guide/missing-prevention", label: "다음 외출을 위한 준비"},
      {href: "/participate", label: "지역사회에서 수색을 돕는 방법"},
    ],
  },
  {
    slug: "fingerprint-registration", reviewed: "2026-12-07", action: "register",
    title: "지문등 사전등록 대상·신청 방법과 정보 갱신 | MissingAlert",
    heading: "경찰청 지문등 사전등록 방법",
    description: "아동, 지적·자폐성·정신장애인, 치매환자의 지문등 사전등록 대상과 안전Dream 신청, 경찰관서 방문 및 정보 갱신 순서를 안내합니다.",
    intro: "경찰이 길을 잃은 분의 신원을 확인하고 보호자에게 연락할 수 있도록 미리 정보를 등록하는 제도입니다. 이미 실종됐다면 등록 절차를 기다리지 말고 경찰에 먼저 신고하세요.",
    steps: [
      "등록 대상은 18세 미만 아동, 나이에 관계없이 지적·자폐성·정신장애가 있는 분, 치매환자입니다. 대상과 보호자 자격이 궁금하면 182에 문의하세요.",
      "최근 얼굴이 선명하게 나온 사진과 보호자 연락처를 준비합니다. 방문 전 경찰관서에 신분 확인, 보호자 관계, 대상 자격을 확인할 서류를 문의하세요.",
      "안전Dream의 사전등록 신청에서 안내에 따라 정보를 입력하거나 대상자와 함께 경찰서·지구대·파출소를 방문합니다. 온라인으로 신청했다면 지문까지 등록됐는지 확인하고 필요하면 방문해 등록합니다.",
      "외모가 달라지거나 보호자 연락처가 바뀌면 등록 내용을 갱신합니다. 수정이나 삭제 절차는 안전Dream 또는 경찰관서에서 확인하세요.",
    ],
    cautions: [
      "MissingAlert에서는 지문을 등록하지 않습니다. 제보란이나 게시판에 지문 사진, 신분증, 증빙 서류를 올리지 마세요.",
      "사전등록으로 현재 위치를 확인할 수는 없습니다. 실종이 발생하면 경찰에 신고하면서 등록 사실을 함께 알려 주세요.",
    ],
    sources: [{href: "https://www.safe182.go.kr/cont/homeLogContents.do?contentsNm=report_info_dicary", label: "경찰청 안전Dream 등록 대상·절차와 자료 관리"}],
    relatedLinks: [
      {href: "/guide/missing-prevention", label: "실종 예방 준비"},
      {href: "/guide/missing-child-response", label: "아이가 실종됐을 때"},
      {href: "/guide/dementia-missing-response", label: "치매환자가 실종됐을 때"},
      {href: "/missing/type/child", label: "실종아동 공개정보"},
    ],
  },
  {
    slug: "missing-prevention", reviewed: "2026-12-07",
    title: "실종 예방 방법과 가족의 외출 전 준비 | MissingAlert",
    heading: "외출 전에 함께 정하는 실종 예방 약속",
    description: "아이와 어르신이 길을 잃었을 때 도움을 청할 방법, 가족이 준비할 사진과 비상 연락 계획, 지역 시설에서 협조를 구하는 방법을 안내합니다.",
    intro: "본인이 이해하고 선택할 수 있는 방법으로 함께 계획을 세우세요. 이미 일행을 잃어버려 안전이 걱정된다면 즉시 경찰에 알리고, 긴급할 때는 112로 신고하세요.",
    steps: [
      "외출 전에 목적지와 귀가 예정 시각을 함께 확인합니다. 사람이 많은 곳에서는 안내소처럼 찾기 쉬운 장소를 짚어 보고, 일행을 놓쳤을 때 누구에게 도움을 청할지 정합니다.",
      "아이와는 안전한 곳에서 멈춰 주변 경찰관이나 시설 직원에게 도움을 요청하는 연습을 합니다. 어르신과는 필요한 경우 보여 줄 연락 카드와 평소 이용하는 이동 경로를 함께 점검합니다.",
      "가족이 바로 찾을 수 있는 비공개 장소에 최근 사진과 비상 연락처를 보관합니다. 외출을 돕는 사람이 바뀔 때는 필요한 정보와 연락 담당자를 확인합니다.",
      "사전등록 대상에 해당하면 안전Dream에서 절차를 확인합니다. 길을 잃을 위험이 있는 어르신의 인식표 등 지역 지원은 가까운 치매안심센터에 문의하세요.",
    ],
    cautions: [
      "이름과 연락처가 누구에게나 보이도록 옷이나 가방 바깥에 적지 마세요. 연락 카드는 필요할 때만 보여 줄 수 있게 보관하세요.",
      "위치 알림이나 휴대전화에만 의존하지 마세요. 배터리가 없거나 말을 하기 어려울 때 쓸 방법도 함께 정하세요.",
    ],
    sources: [
      {href: "https://www.safe182.go.kr/cont/homeLogContents.do?contentsNm=182_miss_main", label: "경찰청 안전Dream 실종아동 예방수칙"},
      {href: "https://www.nid.or.kr/", label: "중앙치매센터 지역 지원 안내"},
    ],
    relatedLinks: [
      {href: "/guide/fingerprint-registration", label: "지문등 사전등록 대상과 신청"},
      {href: "/guide/missing-child-response", label: "아동 실종 초기 대응"},
      {href: "/guide/missing-elderly", label: "고령자 실종 초기 대응"},
      {href: "/missing/type/child", label: "실종아동 공개정보"},
      {href: "/participate", label: "지역 기관과 함께 참여하기"},
    ],
  },
];

export const getPublicGuide = (slug: string): PublicGuide | undefined => PUBLIC_GUIDES.find((guide) => guide.slug === slug);

const asText = (value: unknown, fallback = ""): string =>
  typeof value === "string" && value.trim().length > 0 ? value.trim() : fallback;

const asPublicAddress = (value: unknown): string => {
  const address = asText(value);
  return /^(?:대한민국|미상|주소\s*미상|지역\s*미상)$/.test(address) ? "" : address;
};

const asNumber = (value: unknown): number | null => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
};

const asPositiveNumber = (value: unknown): number | null => {
  const parsed = asNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
};

const asDate = (value: unknown): Date | null => {
  if (!value) return null;
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value;
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  if (typeof value === "object") {
    const timestamp = value as TimestampLike;
    if (typeof timestamp.toDate === "function") return timestamp.toDate();
    if (typeof timestamp.seconds === "number") return new Date(timestamp.seconds * 1000);
  }
  return null;
};

export const isSearchIndexableMissingPerson = publicCase;

export const toPublicMissingPerson = (id: string, data: Record<string, any>): PublicMissingPerson => {
  const location = data.location && typeof data.location === "object" ? data.location : {};
  return {
    id,
    name: asText(data.name, "이름 미상"),
    age: asPositiveNumber(data.currentAge ?? data.age),
    ageAtMissing: asPositiveNumber(data.ageAtMissing),
    gender: asText(data.gender, "U"),
    address: asPublicAddress(location.address ?? data.address),
    missingDate: (typeof data.missingDate === "string" ? missingInstant(data.missingDate) : asDate(data.missingDate))?.toISOString() ?? null,
    description: asText(data.description ?? data.clothes, "인상착의 정보 없음"),
    type: asText(data.type, "unknown"),
    photo: photoPath(id, data) ? PUBLIC_SITE_ORIGIN + photoPath(id, data) : null,
    height: asPositiveNumber(data.height),
    clothes: asText(data.clothes),
    updatedAt: asDate(data.updatedAt ?? data.sourceLastSeenAt),
  };
};

const escapeHtml = (value: unknown): string => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const escapeXml = escapeHtml;

const genderLabel = (gender: string): string => gender === "M" ? "남성" : gender === "F" ? "여성" : "성별 미상";
const typeLabel = (type: string): string => ({
  missing_child: "실종 아동", runaway: "실종자", disabled: "실종 장애인",
  dementia: "실종 치매환자", facility: "시설 보호 대상자", unknown: "신원불상자",
}[type] || "실종자");

const formatKoreanDate = (value: string | Date | null): string => !value ? "일시 미상" :
  new Intl.DateTimeFormat("ko-KR", {year: "numeric", month: "long", day: "numeric", timeZone: "Asia/Seoul"}).format(new Date(value));
const formatShortKoreanDate = (value: string | null): string => !value ? "" :
  new Intl.DateTimeFormat("ko-KR", {month: "numeric", day: "numeric", timeZone: "Asia/Seoul"}).format(new Date(value));
const compactAddress = (address: string): string => address.trim().split(/\s+/).slice(0, 3).join(" ");
const formatKoreanDateTime = (value: Date): string =>
  new Intl.DateTimeFormat("ko-KR", {year: "numeric", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul"}).format(value);

export const isMissingPersonWithinDays = (person: PublicMissingPerson, days: number, now = new Date()): boolean => {
  if (!person.missingDate || !Number.isFinite(days) || days <= 0) return false;
  const occurredAt = new Date(person.missingDate).getTime();
  if (!Number.isFinite(occurredAt)) return false;
  const elapsed = now.getTime() - occurredAt;
  return elapsed >= 0 && elapsed < days * 24 * 60 * 60 * 1000;
};

const publicAgeLabels = (person: PublicMissingPerson): string[] => {
  if (person.type === "missing_child") {
    if (person.ageAtMissing !== null && person.age !== null) {
      return [`실종 당시 ${person.ageAtMissing}세`, `현재 ${person.age}세 추정`];
    }
    if (person.ageAtMissing !== null) return [`실종 당시 ${person.ageAtMissing}세`];
    if (person.age !== null) return [`현재 공개 연령 ${person.age}세`, "실종 당시 아동으로 분류된 사건"];
    return ["실종 당시 아동으로 분류된 사건"];
  }
  return [person.age === null ? "공개 연령 정보 없음" : `현재 공개 연령 ${person.age}세`];
};
const publicAgeLabel = (person: PublicMissingPerson): string => publicAgeLabels(person).join(" · ");

export interface PublicReportTimelineItem {
  id: string;
  reportType: string;
  occurredAt: string;
  publicDescription: string;
  publicLocationText: string;
  publicStatus: "approved" | "forwarded" | "confirmed";
}

export const buildMissingPersonTitle = (person: PublicMissingPerson): string => {
  const age = person.type === "missing_child"
    ? (person.ageAtMissing === null ? "" : `(실종 당시 ${person.ageAtMissing}세)`)
    : (person.age === null ? "" : `(현재 ${person.age}세)`);
  const address = person.address ? ` - ${compactAddress(person.address)}` : "";
  const date = formatShortKoreanDate(person.missingDate);
  return `[${typeLabel(person.type)} 찾습니다] ${person.name}${age}${address}${date ? ` · ${date}` : ""}`;
};

export const getPublicRegion = (slug: string): PublicRegion | undefined => PUBLIC_REGIONS.find((region) => region.slug === slug);
export const getPublicRegionForAddress = (address: string): PublicRegion | undefined => {
  const normalized = address.trim().replace(/^대한민국\s*/, "");
  return PUBLIC_REGIONS.find((region) => region.aliases.some((alias) => normalized === alias || normalized.startsWith(`${alias} `)));
};

export const getPublicSubRegionName = (address: string, region: PublicRegion): string | null => {
  const normalizedAddress = address.trim().replace(/^대한민국\s*/, "");
  const matchedRegion = getPublicRegionForAddress(normalizedAddress);
  if (matchedRegion?.slug !== region.slug) return null;
  const tokens = normalizedAddress.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return null;
  const second = tokens[1];
  const third = tokens[2] || "";
  const candidate = /(?:시|군)$/.test(second) && /구$/.test(third) ? `${second} ${third}` : second;
  // Only publish district-shaped Korean names from free-form occurrence addresses.
  return /^[가-힣]+[시군구](?: [가-힣]+구)?$/.test(candidate) ? candidate : null;
};

export const buildPublicSubRegionCandidates = (
  persons: PublicMissingPerson[],
  minimumActiveCases = 3,
  limit = Number.MAX_SAFE_INTEGER
): PublicSubRegionCandidate[] => {
  const groups = new Map<string, PublicSubRegionCandidate>();
  persons.forEach((person) => {
    const region = getPublicRegionForAddress(person.address);
    if (!region) return;
    const name = getPublicSubRegionName(person.address, region);
    if (!name) return;
    const slug = name.normalize("NFKC").replace(/\s+/g, "-");
    const key = `${region.slug}:${slug}`;
    const existing = groups.get(key);
    if (existing) existing.persons.push(person);
    else groups.set(key, {regionSlug: region.slug, regionName: region.name, name, slug, persons: [person]});
  });
  return [...groups.values()]
    .filter((candidate) => candidate.persons.length >= minimumActiveCases)
    .map((candidate) => ({
      ...candidate,
      persons: [...candidate.persons].sort((a, b) => (b.missingDate || "").localeCompare(a.missingDate || "")),
    }))
    .sort((a, b) => b.persons.length - a.persons.length || `${a.regionSlug}:${a.slug}`.localeCompare(`${b.regionSlug}:${b.slug}`))
    .slice(0, Math.max(0, limit));
};
export const getPublicMissingType = (slug: string): PublicMissingType | undefined =>
  PUBLIC_MISSING_TYPES.find((missingType) => missingType.slug === slug);
export const getPublicMissingTypeForType = (type: string): PublicMissingType | undefined =>
  PUBLIC_MISSING_TYPES.find((missingType) => missingType.types.includes(type));

const buildAppUrl = (personId: string): string => {
  const params = new URLSearchParams({personId});
  return `${PUBLIC_SITE_ORIGIN}/map?${params.toString()}`;
};

const baseStyles = `
:root{font-family:var(--portal-font);color:var(--portal-slate-950);background:#fff;--navy:#173554;--red:#c9403a;--line:#dfe5ec;--muted:#617085;--paper:#fff;--soft:#f6f8fb}*{box-sizing:border-box}body{margin:0}.wrap{max-width:780px;margin:auto;padding:22px 16px 48px}.brand{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}.brand a{color:var(--navy);font-weight:600;text-decoration:none}.status{display:inline-flex;align-items:center;gap:7px;border-radius:0;background:#fff0ef;color:#a92f2a;font-size:.875rem;font-weight:600;padding:7px 10px}.status:before{content:"";width:8px;height:8px;border-radius:0;background:var(--red)}.card{background:var(--paper);border:1px solid var(--line);border-radius:0;overflow:hidden;box-shadow:none}.photo{width:100%;max-height:520px;object-fit:contain;background:#edf0f4}.content{padding:22px}.eyebrow{color:var(--red);font-size:.875rem;font-weight:600;letter-spacing:normal;margin:0}h1{font-size:clamp(1.65rem,5vw,2.3rem);line-height:1.25;margin:.45rem 0 .8rem}h2{font-size:1.08rem;margin:24px 0 8px}.summary{color:#425168;line-height:1.7;margin:0}.supporting{margin-top:14px;color:#425168;line-height:1.75}.count-note{margin:14px 0 0;padding:12px 14px;border-radius:0;background:#eef4fa;color:#294866;font-weight:600;line-height:1.6}.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:18px 0}.fact{padding:13px;border-radius:0;background:var(--soft)}.label{display:block;color:var(--muted);font-size:.875rem;margin-bottom:4px}.notice{border-left:4px solid var(--red);padding:12px 14px;background:#fff5f4;line-height:1.65}.actions{display:grid;gap:10px;margin-top:20px}.cta{display:flex;align-items:center;justify-content:center;min-height:48px;border:0;border-radius:var(--portal-radius-control);background:var(--navy);color:#fff;text-align:center;text-decoration:none;font:inherit;font-weight:600;padding:13px 18px;cursor:pointer}.cta.secondary{background:#fff;color:var(--navy);border:1px solid #b9c6d5}.call-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}.sticky{position:fixed;z-index:10;left:16px;right:16px;bottom:max(12px,env(safe-area-inset-bottom));box-shadow:none}.related,.link-grid{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.related a,.link-grid a{border:1px solid var(--line);border-radius:0;background:#fff;color:var(--navy);font-size:.875rem;font-weight:600;padding:8px 11px;text-decoration:none}.link-section{margin-top:24px}.link-section h2{margin-bottom:6px}.source{margin:18px 0 0;color:var(--muted);font-size:.875rem;line-height:1.65}.updated{color:var(--muted);font-size:.875rem}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;margin-top:16px}.person-card{display:flex;flex-direction:column;background:#fff;border:1px solid var(--line);border-radius:0;overflow:hidden;color:inherit;text-decoration:none}.person-card img{width:100%;height:220px;object-fit:contain;background:#edf0f4}.person-card .placeholder{display:grid;height:160px;place-items:center;background:#edf0f4;color:var(--muted);font-weight:600}.person-card .body{padding:16px}.person-card h2{margin:0 0 8px;font-size:1.05rem}.person-card p{margin:4px 0;color:#4c5b70;font-size:.88rem;line-height:1.5}.back{display:inline-flex;margin-top:22px;color:var(--navy);font-weight:600}.empty{padding:28px;border:1px solid var(--line);border-radius:0;background:#fff;color:var(--muted)}.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:20px 0}.stat{padding:16px;border:1px solid var(--line);border-radius:0;background:#fff}.stat strong{display:block;font-size:1.4rem;color:var(--navy)}@media(min-width:640px){body{padding-bottom:0}.wrap{padding-top:32px}.content{padding:28px}.actions{grid-template-columns:1.35fr .65fr}.call-grid{grid-column:1/-1}.sticky{display:none}}`;

const portalSeoStyles = `
.seo-wrap{width:100%;margin:0 auto}.seo-detail-wrap{max-width:68rem}.seo-panel{border:1px solid var(--portal-slate-200);border-radius:0;background:#fff;box-shadow:none}
.seo-photo-link{display:flex;flex-direction:column;align-self:start;background:#edf0f4;text-align:center}.seo-photo-link span{display:block;padding:12px;font-weight:700;text-decoration:underline}.seo-photo-link .seo-photo{height:auto;aspect-ratio:4/5;object-fit:contain}.seo-detail-card{overflow:hidden}.seo-detail-grid{display:grid}.seo-photo{width:100%;max-height:38rem;object-fit:contain;background:#edf0f4}.seo-content{padding:1.25rem}.seo-content h2,.seo-wrap h2{margin:1.5rem 0 .5rem;color:var(--portal-slate-950);font-size:1.1rem}.summary{margin:0;color:#425168;line-height:1.75}.supporting{margin:1rem 0 0;color:#425168;line-height:1.75}.count-note{margin:0;padding:.8rem .9rem;border-radius:0;background:#eef4fa;color:#294866;font-weight:600;line-height:1.6}.facts,.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:.7rem;margin:1.1rem 0}.fact,.stat{padding:.9rem;border-radius:0;background:var(--portal-slate-50)}.stat{border:1px solid var(--portal-slate-200);background:#fff}.stat strong{display:block;color:var(--portal-navy-800);font-size:1.35rem}.label{display:block;margin-bottom:.25rem;color:var(--portal-slate-500);font-size:.875rem}.notice{margin-top:1.25rem;border-left:4px solid var(--portal-red-600);background:#fff5f4;padding:.85rem .95rem;line-height:1.65}.actions{display:grid;gap:.65rem;margin-top:1.25rem}.cta{display:flex;min-height:3rem;align-items:center;justify-content:center;border:0;border-radius:var(--portal-radius-control);background:var(--portal-navy-800);color:#fff;font:inherit;font-weight:600;padding:.8rem 1rem;text-align:center;text-decoration:none;cursor:pointer}.cta.secondary{border:1px solid #b9c6d5;background:#fff;color:var(--portal-navy-800)}.call-grid{display:grid;grid-template-columns:1fr 1fr;gap:.65rem}.sticky{position:fixed;z-index:60;right:1rem;bottom:max(.75rem,env(safe-area-inset-bottom));left:1rem;box-shadow:none}
.related,.link-grid{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:.75rem}.related a,.link-grid a{border:1px solid var(--portal-slate-200);border-radius:0;background:#fff;color:var(--portal-navy-800);font-size:.875rem;font-weight:600;padding:.5rem .7rem;text-decoration:none}.link-section{margin-top:1.25rem}.source,.updated{color:var(--portal-slate-500);font-size:.875rem;line-height:1.65}.source{margin:1rem 0 0}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(14rem,1fr));gap:.85rem;margin-top:1rem}.person-card{display:flex;min-width:0;flex-direction:column;overflow:hidden;border:1px solid var(--portal-slate-200);border-radius:0;background:#fff;color:inherit;text-decoration:none;box-shadow:none}.person-card:hover,.person-card:focus-visible{border-color:#93c5fd;box-shadow:none}.person-card img{width:100%;height:14rem;object-fit:contain;background:#edf0f4}.person-card .placeholder{display:grid;height:10rem;place-items:center;background:#edf0f4;color:var(--portal-slate-500);font-weight:600}.person-card .body{padding:1rem}.person-card h2{margin:0 0 .5rem;font-size:1.05rem}.person-card p{margin:.25rem 0;color:#4c5b70;font-size:.875rem;line-height:1.5}.empty{padding:1.75rem;border:1px dashed var(--portal-slate-200);border-radius:0;background:#fff;color:var(--portal-slate-500)}.back{display:inline-flex;margin-top:1.25rem;color:var(--portal-navy-800);font-weight:600}
.collaboration{margin-top:1.5rem;border-top:1px solid var(--portal-slate-200);padding-top:.25rem}.collaboration-head{display:flex;flex-wrap:wrap;align-items:end;justify-content:space-between;gap:.75rem}.collaboration-counts{display:flex;flex-wrap:wrap;gap:.45rem;margin:.8rem 0}.collaboration-counts span{border-radius:0;background:var(--portal-slate-100);padding:.45rem .65rem;color:#475569;font-size:.875rem;font-weight:600}.collaboration-list{display:grid;gap:.65rem;margin:.8rem 0 0;padding:0;list-style:none}.collaboration-item{display:block;border:1px solid var(--portal-slate-200);border-radius:0;background:var(--portal-slate-50);padding:.85rem;color:inherit;text-decoration:none}.collaboration-item:hover,.collaboration-item:focus-visible{border-color:#93c5fd;background:#fff}.collaboration-item__head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.5rem;color:var(--portal-slate-500);font-size:.875rem}.collaboration-kind{color:var(--portal-navy-800);font-weight:600}.collaboration-kind[data-kind='verified_sighting']{color:#047857}.collaboration-item p{margin:.5rem 0 0;color:#334155;line-height:1.65}.collaboration-meta{font-size:.875rem}.collaboration-state{margin-top:.8rem;border-radius:0;background:var(--portal-slate-50);padding:1rem;color:var(--portal-slate-500)}.collaboration-more{display:inline-flex;margin-top:.9rem;color:var(--portal-navy-800);font-weight:600}
@media(min-width:760px){.seo-content{padding:1.75rem}.seo-detail-grid{grid-template-columns:minmax(17rem,.8fr) minmax(0,1.2fr)}.seo-photo{height:100%;max-height:none}.actions{grid-template-columns:1.35fr .65fr}.call-grid{grid-column:1/-1}.sticky{display:none}}
@media(max-width:640px){.call-grid{grid-template-columns:1fr}.person-card img{height:12rem}}
`;

const formatPublicActivity = (value: string | null): string => {
  if (!value) return "활동 기록 없음";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "활동 시각 확인 필요" : formatKoreanDateTime(date);
};

const legacyReportsToPreview = (
  personId: string,
  publicReports: PublicReportTimelineItem[],
): PublicCaseCollaborationPreview => {
  const latestItems: PublicVerifiedSightingDto[] = publicReports.map((report) => ({
    id: report.id,
    caseId: personId,
    kind: "verified_sighting",
    occurredAt: report.occurredAt,
    createdAt: report.occurredAt,
    publicDescription: report.publicDescription,
    publicLocationText: report.publicLocationText,
    publicStatus: report.publicStatus,
    sourceLabel: report.publicStatus === "confirmed" ? "사용자 제보 · 관계기관 확인" : report.publicStatus === "forwarded" ? "사용자 제보 · 관계기관 전달" : "사용자 제보 · 운영 검토 완료",
    href: `/missing/${encodeURIComponent(personId)}#public-report-${encodeURIComponent(report.id)}`,
    readOnly: true,
  }));
  const latestActivityAt = latestItems
    .map((item) => item.createdAt)
    .sort((left, right) => right.localeCompare(left))[0] || null;
  return {
    summary: {caseId: personId, questionCount: 0, supportCount: 0, verifiedSightingCount: latestItems.length, latestActivityAt, capped: false},
    latestItems: latestItems.slice(0, 3),
    capped: false,
  };
};

const collaborationItemContent = (item: PublicCollaborationItem): string =>
  item.kind === "verified_sighting" ? item.publicDescription : item.title || item.content;

const renderCaseCollaboration = (
  personId: string,
  preview: PublicCaseCollaborationPreview | null | undefined,
  publicReports: PublicReportTimelineItem[],
): string => {
  const communityUrl = `${PUBLIC_SITE_ORIGIN}/community?personId=${encodeURIComponent(personId)}`;
  if (preview === null) {
    return `<section class="collaboration" aria-labelledby="case-collaboration-title"><div class="collaboration-head"><div><h2 id="case-collaboration-title">사건별 안전 소통</h2><p class="summary">사건에 연결된 공개 글과 검토된 목격 정보만 연결합니다.</p></div></div><p class="collaboration-state" role="status">소통 현황을 불러오지 못했습니다. 전체 피드에서 다시 확인해 주세요.</p><a class="collaboration-more" rel="nofollow" href="${escapeHtml(communityUrl)}">전체 소통 보기 →</a></section>`;
  }
  const resolved = preview || legacyReportsToPreview(personId, publicReports);
  const summary = resolved.summary;
  const items = resolved.latestItems.slice(0, 3);
  const itemMarkup = items.map((item) => {
    const itemUrl = `${communityUrl}&itemId=${encodeURIComponent(item.id)}`;
    const label = {"verified_sighting": "검토된 목격", question: "문의", support: "응원", free: "자유소통", info: "정보공유"}[item.kind];
    const meta = item.kind === "verified_sighting"
      ? `${item.sourceLabel} · ${item.publicLocationText}`
      : `${item.authorLabel} · 공감 ${item.likeCount}`;
    return `<li><a class="collaboration-item" id="${item.kind === "verified_sighting" ? `public-report-${escapeHtml(item.id)}` : `community-item-${escapeHtml(item.id)}`}" rel="nofollow" href="${escapeHtml(itemUrl)}"><span class="collaboration-item__head"><strong class="collaboration-kind" data-kind="${escapeHtml(item.kind)}">${label}</strong><time datetime="${escapeHtml(item.createdAt)}">${escapeHtml(formatPublicActivity(item.createdAt))}</time></span><p>${escapeHtml(collaborationItemContent(item))}</p><p class="collaboration-meta">${escapeHtml(meta)}</p></a></li>`;
  }).join("");
  return `<section class="collaboration" aria-labelledby="case-collaboration-title"><div class="collaboration-head"><div><h2 id="case-collaboration-title">사건별 안전 소통</h2><p class="summary">사건에 연결된 공개 글과 운영 검토를 마친 목격 정보만 표시합니다.</p></div><p class="updated">최근 활동 ${escapeHtml(formatPublicActivity(summary.latestActivityAt))}</p></div><div class="collaboration-counts" aria-label="소통 유형별 건수"><span>자유소통 ${summary.freeCount || 0}${resolved.capped ? "+" : ""}</span><span>정보공유 ${summary.infoCount || 0}${resolved.capped ? "+" : ""}</span><span>문의 ${summary.questionCount}${resolved.capped ? "+" : ""}</span><span>응원 ${summary.supportCount}${resolved.capped ? "+" : ""}</span><span>검토된 목격 ${summary.verifiedSightingCount}${resolved.capped ? "+" : ""}</span></div>${itemMarkup ? `<ol class="collaboration-list">${itemMarkup}</ol>` : `<p class="collaboration-state">아직 공개 소통이 없습니다. 전체 피드에서 첫 문의나 응원을 남길 수 있습니다.</p>`}${resolved.capped ? `<p class="source">표시 상한에 도달해 건수는 최소값이며 최신 공개 항목 3건만 표시합니다.</p>` : ""}<p class="source">공식 확인 정보와 다를 수 있으며 정확한 좌표·연락처·원문은 공개하지 않습니다.</p><a class="collaboration-more" rel="nofollow" href="${escapeHtml(communityUrl)}">전체 소통 보기 →</a></section>`;
};

// Never forward search parameters or authentication cookies with analytics.
const postMetric = `payload => {
  const body = JSON.stringify(payload);
  if (window.fetch) {
    void fetch("/api/seo/events", {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer", keepalive: true,
      headers: {"Content-Type": "application/json"}, body
    }).catch(() => {});
  } else if (!location.search && navigator.sendBeacon) {
    navigator.sendBeacon("/api/seo/events", new Blob([body], {type: "application/json"}));
  }
}`;

const conversionScript = (pageGroup: string, regionSlug?: string): string => `<script>(() => {
  if (!window.fetch || navigator.webdriver || /bot|crawler|spider|slurp|bingpreview/i.test(navigator.userAgent)) return;
  const pageGroup = ${JSON.stringify(pageGroup)};
  const post = ${postMetric};
  const send = event => post({event, pageGroup});
  if (pageGroup === "region") {
    const visible = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", visible);
      post({event: "region_view", pageGroup, region: ${JSON.stringify(getPublicRegion(regionSlug || "")?.slug || null)}});
    };
    document.addEventListener("visibilitychange", visible);
    visible();
  }
  document.addEventListener("click", e => {
    if (e.target.closest?.('a[href="tel:112"],a[href="tel:182"]')) send("official_report_click");
  }, true);
})();</script>`;

// Register before the browser starts loading cards, including lazy images.
// A missing upstream photo must not leave an unusable enlargement link.
const photoFallback = `<script>document.addEventListener("error",function(event){
  var image=event.target;
  if(!(image instanceof HTMLImageElement)||!image.matches(".person-card img,.seo-photo-link img"))return;
  var link=image.closest(".seo-photo-link"),notice=document.createElement("div");
  notice.className=link?"seo-photo empty":"placeholder";
  notice.textContent="사진을 불러올 수 없습니다";
  (link||image).replaceWith(notice);
},true);</script>`;

const buildSearchEntryTrackingScript = (pageGroup: string, regionSlug?: string): string => conversionScript(pageGroup, regionSlug) + `<script>(()=>{const source=(()=>{try{const h=new URL(document.referrer).hostname.toLowerCase();if(!h||h===location.hostname||h.endsWith("missingalert.kr"))return"direct";if(h.includes("google."))return"google";if(h.includes("naver."))return"naver";if(h.includes("bing."))return"bing";if(h.includes("daum.")||h.includes("kakao."))return"daum";return"other"}catch{return"direct"}})(),isSearch=["google","naver","bing","daum"].includes(source),human=!navigator.webdriver&&!/bot|crawler|spider|slurp|bingpreview/i.test(navigator.userAgent),track=(event,caseId)=>(${postMetric})({event,caseId:caseId||null,source,pageGroup:${JSON.stringify(pageGroup)}}),entryKey="seo_search_entry:"+location.pathname,detailKey="seo_detail_started:"+location.pathname,once=(key,event,caseId)=>{try{if(sessionStorage.getItem(key)==="1")return;sessionStorage.setItem(key,"1")}catch{}track(event,caseId)};if(human&&isSearch&&!document.hidden)setTimeout(()=>{if(!document.hidden)once(entryKey,"seo_search_entry")},1200);document.querySelectorAll("[data-seo-case-id]").forEach((link)=>link.addEventListener("click",()=>{if(!human||!isSearch)return;once(entryKey,"seo_search_entry");once(detailKey,"seo_detail_started",link.dataset.seoCaseId)}))})();</script>`;

export const buildMissingPersonHtml = (
  person: PublicMissingPerson,
  publicReports: PublicReportTimelineItem[] = [],
  relatedPersons: PublicMissingPerson[] = [],
  collaborationPreview?: PublicCaseCollaborationPreview | null,
): string => {
  const canonicalUrl = `${PUBLIC_SITE_ORIGIN}/missing/${encodeURIComponent(person.id)}`;
  const ageLabel = publicAgeLabel(person);
  const title = buildMissingPersonTitle(person);
  const dateLabel = formatKoreanDate(person.missingDate);
  const occurrencePhrase = person.address ? `${person.address}에서 실종된` : "실종된";
  const reviewedReportSummary = publicReports.length > 0 ? ` 운영자 검토를 마친 사용자 제보 ${publicReports.length}건도 함께 확인할 수 있습니다.` : "";
  const summary = `${dateLabel} ${occurrencePhrase} ${person.name}님(${ageLabel}, ${genderLabel(person.gender)})의 안전Dream 공개 정보입니다. 사진과 인상착의, 실종 발생 지역을 확인하고 목격 시 112 또는 182로 제보해 주세요.${reviewedReportSummary}`;
  const imageMeta = `<meta property="og:image" content="${PUBLIC_SITE_ORIGIN}/images/missingalert-share-fallback-v1.png" /><meta name="twitter:card" content="summary_large_image" />`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org", "@type": "WebPage", name: title, url: canonicalUrl,
    description: summary, inLanguage: "ko-KR", dateModified: person.updatedAt?.toISOString(),
    isPartOf: {"@type": "WebSite", name: "실종자알림", url: PUBLIC_SITE_ORIGIN},
    about: {"@type": "Person", name: person.name, gender: genderLabel(person.gender), image: person.photo || undefined, description: person.description},
  }).replace(/</g, "\\u003c");
  const sharePayload = JSON.stringify({title: "공개 수색 정보", text: "링크에서 최신 공개 상태를 확인해 주세요. 공개 종료 후에는 게시물을 삭제해 주세요.", url: `${PUBLIC_SITE_ORIGIN}/share/${encodeURIComponent(person.id)}`}).replace(/</g, "\\u003c");
  const region = getPublicRegionForAddress(person.address);
  const missingType = getPublicMissingTypeForType(person.type);
  const relatedLinks = [
    `<a href="${PUBLIC_SITE_ORIGIN}/missing">실종자 검색·조회</a>`,
    missingType ? `<a href="${PUBLIC_SITE_ORIGIN}/missing/type/${missingType.slug}">${escapeHtml(missingType.name)} 현황</a>` : "",
    region ? `<a href="${PUBLIC_SITE_ORIGIN}/missing/region/${region.slug}">${escapeHtml(region.name)} 실종자 현황</a>` : "",
    isMissingPersonWithinDays(person, 30) ? `<a href="${PUBLIC_SITE_ORIGIN}/missing/recent">최근 실종자 현황</a>` : "",
  ].filter(Boolean).join("");
  const relatedPersonLinks = relatedPersons.slice(0, 3).map((related) =>
    `<a class="person-card" data-seo-case-id="${escapeHtml(related.id)}" href="${PUBLIC_SITE_ORIGIN}/missing/${encodeURIComponent(related.id)}"><div class="body"><h2>${escapeHtml(related.name)}님</h2><p>${escapeHtml(formatKoreanDate(related.missingDate))}</p>${related.address ? `<p>${escapeHtml(related.address)}</p>` : ""}</div></a>`).join("");
  const relatedPersonSection = region && relatedPersonLinks ? `<section aria-labelledby="same-region-title"><h2 id="same-region-title">같은 지역의 최근 공개 정보</h2><div class="grid">${relatedPersonLinks}</div></section>` : "";
  const collaborationSection = renderCaseCollaboration(person.id, collaborationPreview, publicReports);

  const detailHeading = `${person.address ? `${compactAddress(person.address)} ` : ""}${typeLabel(person.type)} ${person.name}님을 찾습니다`;
  const head = `<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(summary)}" /><meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1" /><link rel="canonical" href="${escapeHtml(canonicalUrl)}" /><link rel="alternate" type="application/rss+xml" title="MissingAlert 최근 공개 수색 정보" href="${PUBLIC_SITE_ORIGIN}/rss.xml" /><meta property="og:type" content="article" /><meta property="og:locale" content="ko_KR" /><meta property="og:site_name" content="실종자알림" /><meta property="og:title" content="${escapeHtml(title)}" /><meta property="og:description" content="${escapeHtml(summary)}" /><meta property="og:url" content="${escapeHtml(canonicalUrl)}" />${imageMeta}<meta name="twitter:title" content="${escapeHtml(title)}" /><meta name="twitter:description" content="${escapeHtml(summary)}" /><script type="application/ld+json">${jsonLd}</script>`;
  const content = `<div class="seo-wrap seo-detail-wrap"><section class="seo-panel seo-detail-card" aria-label="공식 실종자 상세"><div class="seo-detail-grid">${person.photo ? `<a class="seo-photo-link" href="${escapeHtml(person.photo)}" referrerpolicy="no-referrer"><img class="seo-photo" src="${escapeHtml(person.photo)}?size=320" width="320" height="400" fetchpriority="high" alt="${escapeHtml(person.name)}님 실종 당시 공개 사진" /><span>사진 크게 보기</span></a>` : `<div class="seo-photo empty">공개 사진이 없습니다.</div>`}<div class="seo-content"><p class="summary">${escapeHtml(summary)}</p><div class="facts"><div class="fact"><span class="label">인적 사항</span>${escapeHtml(`${ageLabel} · ${genderLabel(person.gender)}`)}</div><div class="fact"><span class="label">안전Dream 공개 분류</span>${escapeHtml(typeLabel(person.type))}</div><div class="fact"><span class="label">실종 일자</span>${escapeHtml(dateLabel)}</div>${person.address ? `<div class="fact"><span class="label">실종 발생 지역</span>${escapeHtml(person.address)}</div>` : ""}${person.height === null ? "" : `<div class="fact"><span class="label">신장</span>${escapeHtml(`${person.height}cm`)}</div>`}<div class="fact"><span class="label">공개 상태</span>안전Dream 현재 공개 중</div></div><h2>인상착의 및 특징</h2><p class="summary">${escapeHtml(person.clothes || person.description || "공개된 특징 정보가 없습니다.")}</p>${collaborationSection}<p class="notice"><strong>목격하거나 관련 정보를 알고 계시면 즉시 경찰 112 또는 안전Dream 182로 제보해 주세요.</strong> 사실 확인이 되지 않은 정보나 개인정보는 온라인에 재게시하지 마세요.</p><div class="actions"><a class="cta" data-seo-event="seo_app_cta_click" rel="nofollow" href="${escapeHtml(buildAppUrl(person.id))}">사진·인상착의와 지도에서 확인</a><a class="cta secondary" data-seo-event="report_started" rel="nofollow" href="${PUBLIC_SITE_ORIGIN}/reports/new?personId=${encodeURIComponent(person.id)}">이 사건에 온라인 제보</a><a class="cta secondary" rel="nofollow" href="/flyer?personId=${encodeURIComponent(person.id)}">QR 전단지 만들기</a><a class="cta secondary" rel="nofollow" href="/alerts?personId=${encodeURIComponent(person.id)}">관심 사건 설정</a><a class="cta secondary" rel="nofollow" href="/shares">이 기기의 공유 기록 관리</a><button class="cta secondary" id="share-case" type="button">공식 페이지 공유</button><div class="call-grid"><a class="cta secondary" data-seo-event="call_112_click" rel="nofollow" href="tel:112">경찰 112 전화</a><a class="cta secondary" data-seo-event="call_182_click" rel="nofollow" href="tel:182">안전Dream 182 전화</a></div></div><nav class="related" aria-label="관련 실종자 정보">${relatedLinks}</nav>${relatedPersonSection}${person.updatedAt ? `<p class="updated">정보 실제 변경: ${escapeHtml(formatKoreanDateTime(person.updatedAt))}</p>` : ""}<p class="source">이 페이지는 경찰청 안전Dream 공개 데이터를 바탕으로 제공합니다. 사건이 종결되거나 공식 출처에서 내려가면 검색 노출에서 제외됩니다. 클릭 측정은 사건별·일자별 합계만 저장하며 방문자 식별정보는 저장하지 않습니다.</p></div></div></section></div>`;
  const scripts = `<a class="cta sticky" data-seo-event="seo_app_cta_click" rel="nofollow" href="${escapeHtml(buildAppUrl(person.id))}">지도에서 바로 확인</a><script>(()=>{const p=${sharePayload},b=document.getElementById("share-case"),caseId=${JSON.stringify(person.id)},source=(()=>{try{const h=new URL(document.referrer).hostname.toLowerCase();if(!h||h===location.hostname||h.endsWith("missingalert.kr"))return"direct";if(h.includes("google."))return"google";if(h.includes("naver."))return"naver";if(h.includes("bing."))return"bing";if(h.includes("daum.")||h.includes("kakao."))return"daum";return"other"}catch{return"direct"}})(),isSearch=["google","naver","bing","daum"].includes(source),track=(event,targetCaseId=caseId)=>(${postMetric})({event,caseId:targetCaseId,source,pageGroup:"detail"}),once=(key,event,targetCaseId=caseId)=>{try{if(sessionStorage.getItem(key)==="1")return;sessionStorage.setItem(key,"1")}catch{}track(event,targetCaseId)};document.querySelectorAll("[data-seo-event]").forEach((link)=>link.addEventListener("click",()=>once("seo_action:"+link.dataset.seoEvent+":"+caseId,link.dataset.seoEvent)));document.querySelectorAll("[data-seo-case-id]").forEach((link)=>link.addEventListener("click",()=>{if(isSearch)once("seo_detail_started:"+location.pathname,"seo_detail_started",link.dataset.seoCaseId)}));const key="seo_detail_view:"+caseId,human=!navigator.webdriver&&!/bot|crawler|spider|slurp|bingpreview/i.test(navigator.userAgent);if(human&&!document.hidden){let seen=false;try{seen=sessionStorage.getItem(key)==="1"}catch{}if(!seen)setTimeout(()=>{if(document.hidden)return;track("seo_detail_view");try{sessionStorage.setItem(key,"1")}catch{}if(isSearch){once("seo_search_entry:"+location.pathname,"seo_search_entry");once("seo_detail_started:"+location.pathname,"seo_detail_started")}},1200);try{const firstKey="missingalert_search_first_seen",returnKey="seo_return_visit",firstSeen=Number(localStorage.getItem(firstKey)||0);if(firstSeen&&Date.now()-firstSeen>=21600000&&sessionStorage.getItem(returnKey)!=="1"){track("seo_return_visit");sessionStorage.setItem(returnKey,"1")}if(isSearch&&!firstSeen)localStorage.setItem(firstKey,String(Date.now()))}catch{}}${shareHistoryScript}if(!b)return;b.addEventListener("click",async()=>{try{if(navigator.share)await navigator.share(p);else await navigator.clipboard.writeText(p.url);rememberSharedCase(caseId,navigator.share?"native":"copy");once("seo_action:share_started:"+caseId,"share_started");b.textContent=navigator.share?"공유 완료":"링크 복사 완료"}catch(e){if(e&&e.name!=="AbortError")b.textContent="공유하지 못했습니다"}})})();</script>`;
  return renderPublicPortalDocument({
    siteOrigin: PUBLIC_SITE_ORIGIN,
    head: head + photoFallback,
    activeNav: "missing",
    hero: {
      eyebrow: "MISSING PERSON / PUBLIC SAFETY PORTAL",
      title: detailHeading,
      description: summary,
      assurances: ["현재 수색 중", "안전Dream 공개정보", "개인정보 최소화"],
      actions: [
        {href: buildAppUrl(person.id), label: "지도에서 확인", rel: "nofollow"},
        {href: `${PUBLIC_SITE_ORIGIN}/reports/new?personId=${encodeURIComponent(person.id)}`, label: "온라인 제보", variant: "secondary", rel: "nofollow"},
      ],
    },
    content,
    pageStyles: portalSeoStyles,
    scripts: scripts + conversionScript("detail"),
  });
};

export interface MissingPersonCollectionLink {href: string; label: string}
const collectionStyles = `
.collection .page-links,.collection .local-links{display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin:.75rem 0}
.collection :is(.page-links,.local-links) a{display:inline-flex;align-items:center;min-height:44px;padding:.45rem .8rem;border:1px solid var(--portal-slate-200);background:white;color:var(--portal-navy-800);font-weight:600}
.collection-options{border:1px solid var(--portal-slate-200);background:#fff}
.collection-options summary{padding:.75rem 1rem;min-height:44px;cursor:pointer;color:var(--portal-navy-800);font-weight:600}
.collection-options summary:focus-visible{outline:3px solid var(--portal-navy-800);outline-offset:2px}
.collection-options .seo-content{padding:0 1rem 1rem}
.collection-options a{display:inline-flex;align-items:center;min-height:44px}
.collection-options .supporting,.collection-options .link-section,.collection-options h2{margin-top:.5rem}
.collection .source{margin:.4rem 0}
.collection .focus-filters{padding:1rem;background:#f2f6fa;border:1px solid #d2dfeb;margin:.75rem 0}
.focus-filters form{display:flex;align-items:end;flex-wrap:wrap;gap:.65rem;margin:.75rem 0}
.focus-filters label{display:grid;gap:.25rem;flex:1 1 10rem;min-width:0;font-weight:700}
.focus-filters :is(select,button,a){font:inherit;min-height:44px;padding:.5rem .75rem;box-sizing:border-box}
.focus-filters select{width:100%;background:white;color:#172d48;border:1px solid #74849a;border-radius:4px}
.focus-filters button{background:#17477b;color:white;border:0;border-radius:4px;font-weight:700;cursor:pointer}
.focus-filters a{display:inline-flex;align-items:center;text-decoration:underline}
.collection .elapsed{color:#164878;font-weight:700}
.collection #collection-list-title{margin:.8rem 0 .25rem}
.collection .grid{margin-top:.5rem;grid-template-columns:repeat(auto-fill,minmax(min(100%,15rem),1fr))}
.collection .person-card .body{min-width:0;overflow-wrap:anywhere}
@media(max-width:640px){
  .c-portal-main__inner{padding:12px}
  .c-page-hero{padding:12px;gap:8px}
  .c-page-hero__title{font-size:1.375rem}
  .c-page-hero__action a{padding:8px}
  .c-portal-content{margin-top:12px}
  .collection .focus-filters{padding:.65rem;margin:.5rem 0}
  .collection .focus-filters p{margin:0}
  .collection .focus-filters form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.5rem;margin:.5rem 0 0}
  .collection .focus-filters select{padding:.4rem;font-size:1rem}
  .collection .focus-filters a{justify-content:center}
  .collection .grid{grid-template-columns:1fr}
  .collection .person-card{flex-direction:row;align-items:flex-start}
  .collection .person-card :is(img,.placeholder){flex:none;width:34%;height:9rem;text-align:center}
  .collection .person-card .body{padding:.6rem}
  .collection .person-card h2{margin-bottom:.2rem}
}`;

export interface MissingPersonCollectionLinkSection {heading: string; links: MissingPersonCollectionLink[]}
export interface MissingPersonCollectionOptions {
  focus?: Focus;
  duration?: (person: PublicMissingPerson) => number | null;
  title: string;
  description: string;
  canonicalPath: string;
  eyebrow: string;
  persons: PublicMissingPerson[];
  supportingCopy?: string;
  relatedLinks?: MissingPersonCollectionLink[];
  linkSections?: MissingPersonCollectionLinkSection[];
  totalCount?: number;
  countDefinition?: string;
  listHeading?: string;
  region?: PublicRegion;
  district?: string;
  pagination?: {page: number; pageCount: number; offset: number};
  latestChange?: Date | null;
  typeSummary?: string;
}

export const paginateCollection = (all: PublicMissingPerson[], raw: unknown, size: number) => {
  if (raw !== undefined && (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw))) return null;
  if (!Number.isSafeInteger(size) || size < 1) return null;
  const page = Number(raw ?? 1);
  const pageCount = Math.max(1, Math.ceil(all.length / size));
  if (!Number.isSafeInteger(page) || page > pageCount) return null;
  const offset = (page - 1) * size;
  const latestChange = all.reduce<Date | null>((latest, row) =>
    row.updatedAt && (!latest || row.updatedAt > latest) ? row.updatedAt : latest, null);
  const counts = PUBLIC_MISSING_TYPES.map((category) => ({
    label: category.name, count: all.filter((row) => category.types.includes(row.type)).length,
  }));
  const other = all.length - counts.reduce((sum, item) => sum + item.count, 0);
  if (other) counts.push({label: "기타", count: other});
  return {
    persons: all.slice(offset, offset + size), totalCount: all.length,
    pagination: {page, pageCount, offset}, latestChange,
    typeSummary: counts.map(({label, count}) => `${label} ${count}건`).join(" · "),
  };
};

export const buildMissingPersonCollectionHtml = (options: MissingPersonCollectionOptions): string => {
  const {page, pageCount, offset} = options.pagination ?? {page: 1, pageCount: 1, offset: 0};
  const focus = options.focus;
  const params = new URLSearchParams();
  if (focus && focus.region !== "all") params.set("region", focus.region);
  if (focus && focus.years !== "all") params.set("years", focus.years);
  const filtered = params.size > 0;
  const pathFor = (n: number) => {
    const query = new URLSearchParams(params);
    if (n > 1) query.set("page", String(n));
    return options.canonicalPath + (query.size ? "?" + query : "");
  };
  const selectedRegion = focus ? getPublicRegion(focus.region) : options.region;
  const regionQuery = selectedRegion ? "?region=" + selectedRegion.slug : "";
  const yearOptions = [["all", "전체 기간"], ["1", "1년 이상 5년 미만"], ["5", "5년 이상 10년 미만"], ["10", "10년 이상"]];
  const option = (key: string, label: string, current: string) =>
    `<option value="${escapeHtml(key)}"${key === current ? " selected" : ""}>${escapeHtml(label)}</option>`;
  const filters = focus ? `<section class="focus-filters" aria-label="명단 선택">
    <p>${escapeHtml(options.countDefinition)}</p>
    <form method="get" action="${escapeHtml(options.canonicalPath)}">
      <label>실종 지역<select name="region">${option("all", "전국", focus.region)}${PUBLIC_REGIONS.map(r => option(r.slug, r.name, focus.region)).join("")}</select></label>
      ${focus.kind === "long-term" ? `<label>실종 기간<select name="years">${yearOptions.map(([k,v]) => option(k,v,focus.years)).join("")}</select></label>` : ""}
      <button type="submit">명단 보기</button>
      ${filtered ? `<a href="${escapeHtml(options.canonicalPath)}">조건 초기화</a>` : ""}
    </form>
  </section>` : "";
  const durationLabel = (person: PublicMissingPerson) => {
    const years = options.duration?.(person);
    return years ? `<p class="elapsed">실종 후 ${years}년 경과</p>` : "";
  };
  const canonicalUrl = `${PUBLIC_SITE_ORIGIN}${pathFor(page)}`;
  const heading = options.title + (page > 1 ? ` · ${page}페이지` : "");
  const title = `${heading} | MissingAlert`;
  const description = options.description + (page > 1 ? ` 실종 일자순 ${page}페이지입니다.` : "");
  const pagination = pageCount > 1 ? `<nav class="page-links" aria-label="명단 페이지">
    ${page > 1 ? `<a rel="prev" href="${escapeHtml(pathFor(page - 1))}">이전 페이지</a>` : ""}
    <span aria-current="page">${page} / ${pageCount} 페이지</span>
    ${page < pageCount ? `<a rel="next" href="${escapeHtml(pathFor(page + 1))}">다음 페이지</a>` : ""}
  </nav>` : "";
  const region = options.region;
  const searchRegion = region ? encodeURIComponent([region.name, options.district].filter(Boolean).join(" ")) : "";
  const local = region ? `<p>${escapeHtml(options.typeSummary)}</p>
    <nav class="local-links" aria-label="지역 지도와 알림">
      <a href="/map?region=${region.slug}">${region.name} 지도</a>
      <a href="/alerts?region=${region.slug}">${region.name} 실종 알림 받기</a>
    </nav>` : "";
  const crumbs = [{name: "홈", item: PUBLIC_SITE_ORIGIN + "/"}];
  if (options.canonicalPath !== "/missing") crumbs.push({name: "전국 실종자 명단", item: PUBLIC_SITE_ORIGIN + "/missing"});
  if (region && options.canonicalPath !== "/missing/region/" + region.slug) {
    crumbs.push({name: region.name, item: PUBLIC_SITE_ORIGIN + "/missing/region/" + region.slug});
  }
  if (page > 1) crumbs.push({name: options.title, item: PUBLIC_SITE_ORIGIN + options.canonicalPath});
  crumbs.push({name: heading, item: canonicalUrl});
  const breadcrumb = JSON.stringify({"@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, index) => ({"@type": "ListItem", position: index + 1, ...crumb})),
  }).replace(/</g, "\\u003c");
  const totalCount = Math.max(options.persons.length, options.totalCount ?? options.persons.length);
  const list = options.persons.map((person, index) => `<a class="person-card" data-seo-case-id="${escapeHtml(person.id)}" href="${PUBLIC_SITE_ORIGIN}/missing/${encodeURIComponent(person.id)}">${person.photo ? `<img src="${escapeHtml(person.photo)}?size=thumb" srcset="${escapeHtml(person.photo)}?size=160 160w, ${escapeHtml(person.photo)}?size=320 320w" sizes="(max-width:640px) 34vw, 240px" alt="${escapeHtml(person.name)}님 공개 사진" width="240" height="240" loading="${index ? "lazy" : "eager"}" />` : `<div class="placeholder">공개 사진 없음</div>`}<div class="body"><h2>${escapeHtml(person.name)}님</h2>${durationLabel(person)}${publicAgeLabels(person).map((label) => `<p>${escapeHtml(label)}</p>`).join("")}<p>${escapeHtml(formatKoreanDate(person.missingDate))}</p>${person.address ? `<p>${escapeHtml(person.address)}</p>` : ""}<p><strong>사진과 인상착의 확인</strong></p></div></a>`).join("");
  const jsonLd = JSON.stringify({"@context": "https://schema.org", "@type": "CollectionPage", name: heading, url: canonicalUrl, description, inLanguage: "ko-KR", mainEntity: {"@type": "ItemList", numberOfItems: totalCount, itemListElement: options.persons.map((person, index) => ({"@type": "ListItem", position: offset + index + 1, url: `${PUBLIC_SITE_ORIGIN}/missing/${encodeURIComponent(person.id)}`, name: buildMissingPersonTitle(person)}))}}).replace(/</g, "\\u003c");
  const relatedLinks = (options.relatedLinks || []).map((link) =>
    `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`).join("");
  const linkSections = (options.linkSections || []).map((section) => `<section class="link-section"><h2>${escapeHtml(section.heading)}</h2><nav class="link-grid" aria-label="${escapeHtml(section.heading)}">${section.links.map((link) => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`).join("")}</nav></section>`).join("");
  const countNote = `현재 공개 수색 정보 ${totalCount}건${totalCount > options.persons.length ? ` · 실종 일자순 ${offset + 1}–${offset + options.persons.length}건 표시` : ""}`;
  const countDefinition = options.countDefinition || "이 수치는 전체 실종 신고 건수가 아니라 경찰청 안전Dream에서 현재 공개 중인 수색 정보 건수입니다.";
  const pageGroup = options.canonicalPath === "/missing" ? "nationwide" : options.canonicalPath.startsWith("/missing/region/") ? "region" : options.canonicalPath.startsWith("/missing/type/") ? "type" : options.canonicalPath === "/missing/recent" ? "recent" : "other";
  const head = `<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}" /><meta name="robots" content="${options.persons.length && !filtered ? "index,follow,max-image-preview:large" : "noindex,follow"}" /><link rel="canonical" href="${escapeHtml(canonicalUrl)}" /><link rel="alternate" type="application/rss+xml" title="MissingAlert 최근 공개 수색 정보" href="${PUBLIC_SITE_ORIGIN}/rss.xml" /><meta property="og:type" content="website" /><meta property="og:locale" content="ko_KR" /><meta property="og:title" content="${escapeHtml(title)}" /><meta property="og:description" content="${escapeHtml(description)}" /><meta property="og:url" content="${escapeHtml(canonicalUrl)}" /><script type="application/ld+json">${jsonLd}</script><script type="application/ld+json">${breadcrumb}</script>`;
  const browseLabel = focus ? "관련 명단과 신고·예방 안내" : pageGroup === "nationwide" ? "지역별·유형별 찾기와 신고 안내" : region ? "시·군·구 및 관련 실종 정보" : "다른 지역·유형과 관련 정보";
  const browse = linkSections || relatedLinks || options.supportingCopy ? `
    <details class="collection-options"${list ? "" : " open"}>
      <summary>${browseLabel}</summary>
      <div class="seo-content">
        <p class="supporting">${escapeHtml(description)}</p>
        ${options.supportingCopy ? `<p class="supporting">${escapeHtml(options.supportingCopy)}</p>` : ""}
        ${linkSections}
        ${relatedLinks ? `<nav class="related" aria-label="관련 실종자 정보">${relatedLinks}</nav>` : ""}
      </div>
    </details>` : "";
  const empty = `<p class="empty">현재 공개 중인 정보가 없습니다.${filtered ? ` <a href="${escapeHtml(options.canonicalPath)}">전국 명단에서 다시 보기</a>` : ""}${pageGroup === "nationwide" ? "" : ` <a href="${PUBLIC_SITE_ORIGIN}/missing">전국 공개 정보 보기</a>`}</p>`;
  const sourceNote = `<p class="source"><a href="/about/data">경찰청 안전Dream 공개 자료</a>${options.latestChange ? ` · 목록 내 최신 변경 <time datetime="${options.latestChange.toISOString()}">${formatKoreanDateTime(options.latestChange)} (한국 시간)` : ""}</p>`;
  const content = `<div class="seo-wrap collection">
    <nav class="local-links" aria-label="공식 신고와 제보"><a href="tel:112">긴급 신고 112</a><a href="tel:182">실종 제보 182</a></nav>
    ${filters}
    ${list && !focus ? browse : ""}
    <section ${focus ? 'aria-label="현재 공개 중인 실종자 명단"' : 'aria-labelledby="collection-list-title"'}>
      ${focus ? "" : `<h2 id="collection-list-title">${escapeHtml(options.listHeading || "현재 공개 중인 실종자 명단")}</h2>${sourceNote}`}
      <div class="grid" aria-label="현재 공개 중인 실종자">${list || empty}</div>
      ${pagination}
      ${focus ? sourceNote : `<p class="source">${escapeHtml(countDefinition)}</p>`}
    </section>
    ${local}
    ${focus ? `<p class="source">공유할 때는 명단 링크를 이용해 주세요. 목격 장소와 연락처는 공개 게시물에 남기지 말고 경찰에 알려 주세요.</p>` : ""}
    ${list && !focus ? "" : browse}
    <nav class="local-links" aria-label="다른 정보 보기">
      ${focus?.kind !== "long-term" ? `<a href="/missing/long-term${regionQuery}">장기 실종자 명단</a>` : ""}
      ${focus?.kind !== "elderly" ? `<a href="/missing/elderly${regionQuery}">고령 실종자 명단</a>` : ""}
      ${focus ? "" : `<a href="/participate${regionQuery}">우리 지역 수색 돕기</a>`}
      ${focus && selectedRegion ? `<a href="/alerts${regionQuery}">${selectedRegion.name} 알림 설정</a>` : ""}
      <a href="/guide/report-sighting">목격 제보 방법</a>
      <a class="back" href="${PUBLIC_SITE_ORIGIN}/map">전국 실종자 지도 확인 →</a>
      <a href="${PUBLIC_SITE_ORIGIN}/community" rel="nofollow">소통 피드</a>
    </nav>
    <p class="source">공식 출처에서 공개 중인 수색 정보만 표시합니다. 종결되거나 내려간 정보는 목록과 검색 노출에서 제외됩니다.</p>
  </div>`;
  return renderPublicPortalDocument({
    siteOrigin: PUBLIC_SITE_ORIGIN,
    head: head + photoFallback,
    activeNav: "missing",
    hero: {
      eyebrow: options.eyebrow,
      title: heading,
      description: browse ? undefined : options.description,
      assurances: [countNote, "종결 정보 자동 제외"],
      actions: focus ? [
        {href: focus.kind === "long-term" ? "/spotlight" + (filtered ? "?" + params : "") : "/guide/missing-elderly",
          label: focus.kind === "long-term" ? "한 분씩 살펴보기" : "고령자 실종 대응"},
        {href: "/participate" + regionQuery, label: "지역 수색 돕기", variant: "secondary"},
      ] : [
        {href: `${PUBLIC_SITE_ORIGIN}/search${region ? "?region=" + searchRegion : ""}`, label: "이름·지역·인상착의로 검색하기"},
        {href: `${PUBLIC_SITE_ORIGIN}/search?mode=appearance${region ? "&region=" + searchRegion : ""}`, label: "옷차림·실종일로 찾기"},
      ],
    },
    content,
    pageStyles: portalSeoStyles + collectionStyles,
    scripts: buildSearchEntryTrackingScript(pageGroup, region?.slug),
  });
};

export const buildMissingPersonStatisticsHtml = (persons: PublicMissingPerson[]): string => {
  const canonicalUrl = `${PUBLIC_SITE_ORIGIN}/missing/statistics`;
  const latestUpdatedAt = persons.reduce<Date | null>((latest, person) =>
    person.updatedAt && (!latest || person.updatedAt > latest) ? person.updatedAt : latest, null);
  const regions = PUBLIC_REGIONS.map((region) => ({
    ...region,
    count: persons.filter((person) => getPublicRegionForAddress(person.address)?.slug === region.slug).length,
  })).filter((region) => region.count > 0).sort((a, b) => b.count - a.count);
  const types = PUBLIC_MISSING_TYPES.map((missingType) => ({
    ...missingType,
    count: persons.filter((person) => missingType.types.includes(person.type)).length,
  })).filter((missingType) => missingType.count > 0);
  const recent7 = persons.filter((person) => isMissingPersonWithinDays(person, 7)).length;
  const recent30 = persons.filter((person) => isMissingPersonWithinDays(person, 30)).length;
  const description = `경찰청 안전Dream에서 현재 공개 중인 수색 정보 ${persons.length}건을 지역·유형·최근 기간별로 집계한 현황입니다. 전체 실종 신고 통계와는 다릅니다.`;
  const regionLinks = regions.map((region) => `<a href="${PUBLIC_SITE_ORIGIN}/missing/region/${region.slug}">${escapeHtml(region.name)} <strong>${region.count}건</strong></a>`).join("");
  const typeLinks = types.map((missingType) => `<a href="${PUBLIC_SITE_ORIGIN}/missing/type/${missingType.slug}">${escapeHtml(missingType.name)} <strong>${missingType.count}건</strong></a>`).join("");
  const jsonLd = JSON.stringify({"@context": "https://schema.org", "@type": "Dataset", name: "현재 공개 수색 정보 현황", url: canonicalUrl, description, inLanguage: "ko-KR", dateModified: latestUpdatedAt?.toISOString(), creator: {"@type": "Organization", name: "실종자알림"}, provider: {"@type": "GovernmentOrganization", name: "경찰청"}, license: SAFE182_OPEN_API_TERMS_URL, isBasedOn: "https://www.safe182.go.kr/"}).replace(/</g, "\\u003c");
  const head = `<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>현재 공개 수색 정보 통계 | 지역·유형별 실종자 현황</title><meta name="description" content="${escapeHtml(description)}" /><meta name="robots" content="${persons.length ? "index,follow,max-snippet:-1" : "noindex,follow"}" /><link rel="canonical" href="${canonicalUrl}" /><link rel="license" href="${SAFE182_OPEN_API_TERMS_URL}" /><link rel="alternate" type="application/rss+xml" title="MissingAlert 최근 공개 수색 정보" href="${PUBLIC_SITE_ORIGIN}/rss.xml" /><script type="application/ld+json">${jsonLd}</script>`;
  const content = `<div class="seo-wrap"><section class="seo-panel seo-content"><p class="notice"><strong>전체 신고 건수와 혼합하지 않습니다.</strong> 아래 숫자는 연간 실종 신고·발견·귀가 통계가 아니라 현재 공개 수색 페이지에서 확인할 수 있는 건수입니다.</p><section class="stats" aria-label="현재 공개 수색 정보 요약"><div class="stat"><strong>${persons.length}건</strong>현재 공개</div><div class="stat"><strong>${recent7}건</strong>최근 7일</div><div class="stat"><strong>${recent30}건</strong>최근 30일</div></section>${latestUpdatedAt ? `<p class="updated">집계 기준: 안전Dream 공개 데이터의 최신 실제 변경 ${escapeHtml(formatKoreanDateTime(latestUpdatedAt))}</p>` : ""}<section class="link-section"><h2>지역별 현재 공개 수색 정보</h2><nav class="link-grid">${regionLinks || "공개 중인 지역 정보가 없습니다."}</nav></section><section class="link-section"><h2>유형별 현재 공개 수색 정보</h2><nav class="link-grid">${typeLinks || "공개 중인 유형 정보가 없습니다."}</nav></section><h2>자료 출처와 산정 기준</h2><p class="summary"><strong>자료 출처: 경찰청.</strong> 경찰청 안전Dream 공개 수색 목록 중 현재 공개 상태이며 검색 노출이 허용된 공식 API 사건만 집계합니다. 종결되거나 공식 출처에서 내려간 사건은 자동으로 제외합니다.</p><p class="source"><strong>데이터 이용조건(라이선스):</strong> 안전Dream OPEN API 이용약관에 따라 비상업적 목적으로 이용하며 자료 출처를 경찰청으로 표시합니다. <a href="${SAFE182_OPEN_API_TERMS_URL}" rel="license noopener noreferrer">안전Dream OPEN API 이용약관</a></p><nav class="related"><a href="${PUBLIC_SITE_ORIGIN}/missing">전국 실종자 조회</a><a href="${PUBLIC_SITE_ORIGIN}/missing/recent">최근 실종자 현황</a><a href="https://www.safe182.go.kr/" rel="noopener noreferrer">경찰청 안전Dream 원문</a></nav></section></div>`;
  return renderPublicPortalDocument({
    siteOrigin: PUBLIC_SITE_ORIGIN,
    head,
    activeNav: "missing",
    hero: {
      eyebrow: "공식 공개정보 집계",
      title: "현재 공개 수색 정보 현황",
      description,
      assurances: [`현재 공개 ${persons.length}건`, "전체 신고 통계와 분리"],
      actions: [
        {href: `${PUBLIC_SITE_ORIGIN}/missing`, label: "실종자 허브"},
        {href: `${PUBLIC_SITE_ORIGIN}/map`, label: "통합 지도", variant: "secondary"},
      ],
    },
    content,
    pageStyles: portalSeoStyles,
    scripts: buildSearchEntryTrackingScript("statistics"),
  });
};

export const buildRegionEmbedHtml = (region: {slug: string; name: string}, options: Parameters<typeof renderWidget>[2]) => renderWidget(region, PUBLIC_SITE_ORIGIN, options);

export const buildMissingPersonsRss = (persons: PublicMissingPerson[]): string => {
  const items = persons.slice(0, 50).map((person) => {
    const url = `${PUBLIC_SITE_ORIGIN}/missing/${encodeURIComponent(person.id)}`;
    const updated = person.updatedAt || (person.missingDate ? new Date(person.missingDate) : null);
    const publicDetails = [
      `${formatKoreanDate(person.missingDate)} ${person.address ? `${person.address}에서 실종된` : "실종된"} ${person.name}님(${publicAgeLabel(person)}, ${genderLabel(person.gender)}, ${typeLabel(person.type)})의 경찰청 안전Dream 공식 공개 수색 정보입니다.`,
      `인상착의 및 특징: ${person.clothes || person.description}.`,
      person.height === null ? "" : `공개 신장: ${person.height}cm.`,
      "목격하거나 관련 정보를 알고 계시면 경찰 112 또는 안전Dream 182로 제보해 주세요.",
    ].filter(Boolean).join(" ");
    return `<item><title>${escapeXml(buildMissingPersonTitle(person))}</title><link>${escapeXml(url)}</link><guid isPermaLink="true">${escapeXml(url)}</guid>${updated && !isNaN(updated.getTime()) ? `<pubDate>${updated.toUTCString()}</pubDate>` : ""}<description>${escapeXml(publicDetails)}</description><source url="https://www.safe182.go.kr/">경찰청 안전Dream 공개정보</source></item>`;
  }).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>MissingAlert 최근 공개 수색 정보</title><link>${PUBLIC_SITE_ORIGIN}/missing/recent</link><description>경찰청 안전Dream에서 현재 공개 중인 최근 실종자 정보입니다.</description><language>ko-KR</language>${items}</channel></rss>`;
};

export const buildGuideHtml = (guide: PublicGuide): string => {
  const canonicalUrl = `${PUBLIC_SITE_ORIGIN}/guide/${guide.slug}`;
  const reviewed = guide.reviewed;
  const steps = guide.steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("");
  const cautions = guide.cautions.map((caution) => `<li>${escapeHtml(caution)}</li>`).join("");
  const sources = (guide.sources || []).map(({href, label}) =>
    `<p><a href="${escapeHtml(href)}" rel="noopener noreferrer">${escapeHtml(label)}</a></p>`).join("");
  const relatedLinks = guide.relatedLinks.map((link) => `<a href="${escapeHtml(link.href)}">${escapeHtml(link.label)}</a>`).join("");
  const jsonLd = JSON.stringify({"@context": "https://schema.org", "@type": "HowTo", name: guide.heading, description: guide.description, url: canonicalUrl, inLanguage: "ko-KR", dateModified: reviewed, step: guide.steps.map((text, index) => ({"@type": "HowToStep", position: index + 1, text}))}).replace(/</g, "\\u003c");
  return renderPublicPortalDocument({
    siteOrigin: PUBLIC_SITE_ORIGIN,
    activeNav: "missing",
    head: `<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${escapeHtml(guide.title)}</title><meta name="description" content="${escapeHtml(guide.description)}" /><meta name="robots" content="index,follow,max-snippet:-1" /><link rel="canonical" href="${canonicalUrl}" /><link rel="alternate" type="application/rss+xml" title="MissingAlert 최근 공개 수색 정보" href="${PUBLIC_SITE_ORIGIN}/rss.xml" /><script type="application/ld+json">${jsonLd}</script>`,
    hero: {
      eyebrow: "", title: guide.heading, description: guide.intro,
      actions: guide.action === "register" ? [
        {href: "https://www.safe182.go.kr/home/dic/dicaryBrowesWrap.do", label: "안전Dream에서 사전등록 신청", rel: "noopener noreferrer"},
        {href: "tel:182", label: "등록 문의 182", variant: "secondary"},
      ] : guide.slug === "missing-report" || guide.action === "report" ? [
        {href: "tel:112", label: "긴급 신고 112"},
        {href: "tel:182", label: "실종 문의 182", variant: "secondary"},
      ] : undefined,
    },
    content: `<article class="seo-content f-guide"><section><h2>${guide.action === "register" ? "신청과 갱신 순서" : "단계별 행동"}</h2><ol>${steps}</ol></section><section><h2>${guide.sources ? "주의할 점" : "하지 말아야 할 행동"}</h2><ul>${cautions}</ul></section><section class="official"><h2>공식 신고·자료 출처</h2>${sources}<p><a href="tel:112">긴급 신고 112</a> · <a href="tel:182">실종아동찾기센터 182</a> · 문자 제보 <strong>#0182</strong></p><p><a href="https://www.safe182.go.kr/cont/homeLogContents.do?contentsNm=report_info_182" rel="noopener noreferrer">경찰청 안전Dream 신고·처리 안내</a></p><p><a href="https://www.safe182.go.kr/index.do">안전Dream 실종아동등 검색·나의 신고내역</a></p><p class="updated">최근 검토일: ${formatKoreanDate(reviewed)}</p></section><nav class="related" aria-label="관련 페이지">${relatedLinks}</nav><p class="source">이 가이드는 일반적인 행동 순서를 안내하며, 현장에서는 경찰의 안내를 우선하세요. 사건별 개인정보는 공식 공개 범위 안에서만 확인·공유해야 합니다.</p></article>`,
    pageStyles: `${baseStyles}.f-guide{max-width:800px;margin:auto}.f-guide ol,.f-guide ul{padding-left:1.5rem;line-height:1.8}.f-guide .official{border-top:1px solid var(--portal-slate-200);padding-top:16px}`,
    scripts: buildSearchEntryTrackingScript("guide"),
  });
};

export const buildGoneHtml = (): string => renderPublicPortalDocument({
  siteOrigin: PUBLIC_SITE_ORIGIN,
  activeNav: "missing",
  head: '<meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>더 이상 공개되지 않는 실종자 정보</title><meta name="robots" content="noindex,nofollow,noarchive" />',
  hero: {eyebrow: "", title: "더 이상 공개되지 않는 정보입니다", actions: [{href: `${PUBLIC_SITE_ORIGIN}/`, label: "현재 실종자 정보 확인"}]},
  content: '<p>사건이 종결되었거나 공식 출처에서 내려간 정보는 검색 노출 대상에서 즉시 제외합니다.</p>',
});

export const buildMissingPersonsSitemap = (persons: PublicMissingPerson[]): string => {
  const urls = persons.map((person) => `<url><loc>${escapeXml(`${PUBLIC_SITE_ORIGIN}/missing/${encodeURIComponent(person.id)}`)}</loc>${person.updatedAt ? `<lastmod>${person.updatedAt.toISOString()}</lastmod>` : ""}</url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`;
};

export const buildCollectionSitemap = (paths: string[], modified: Record<string, string> = {}): string => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<url><loc>${escapeXml(`${PUBLIC_SITE_ORIGIN}${path}`)}</loc>${modified[path] ? `<lastmod>${escapeXml(modified[path])}</lastmod>` : ""}</url>`).join("")}</urlset>`;
export const buildSitemapIndex = (paths: string[]): string => `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((path) => `<sitemap><loc>${escapeXml(`${PUBLIC_SITE_ORIGIN}${path}`)}</loc></sitemap>`).join("")}</sitemapindex>`;
