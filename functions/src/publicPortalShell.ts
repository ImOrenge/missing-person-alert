export type PublicPortalNavId = "home" | "missing" | "search" | "public-reports" | "map" | "community" | "news" | "statistics";

export interface PublicPortalAction {
  href: string;
  label: string;
  variant?: "primary" | "secondary";
  rel?: string;
}

export interface PublicPortalHero {
  eyebrow: string;
  title: string;
  description?: string;
  assurances?: string[];
  actions?: PublicPortalAction[];
}

export interface PublicPortalDocumentOptions {
  siteOrigin: string;
  head: string;
  activeNav: PublicPortalNavId;
  hero: PublicPortalHero;
  content: string;
  pageStyles?: string;
  scripts?: string;
}

const escapeHtml = (value: unknown): string => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#039;");

const normalizeOrigin = (value: string): string => value.replace(/\/+$/, "");

// Native details retains keyboard toggling even when scripts are unavailable.
const headerDisclosureScript = `<script>(() => {
  const menus = document.querySelectorAll('.c-app-header[data-renderer="server"] details');
  function closeOutside(event) {
    menus.forEach(menu => {
      if (menu.open && !menu.contains(event.target)) menu.open = false;
    });
  }
  document.addEventListener('focusin', closeOutside);
  document.addEventListener('click', closeOutside);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const menu = Array.from(menus).find(item => item.open && item.contains(document.activeElement));
    if (!menu) return;
    event.preventDefault();
    menu.open = false;
    menu.querySelector('summary').focus();
  });
})();</script>`;

// Mirror the display preferences read by Accessibility.tsx before first paint.
// Only known boolean values may affect the document. A blocked store is optional.
const displayPreferences = `<script>(() => {
  const key = 'ma.accessibility.v1';
  function apply() {
    let value = {};
    try { value = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch {}
    for (const name of ['large', 'contrast', 'still']) {
      document.documentElement.classList.toggle('ma-' + name, value[name] === true);
    }
  }
  apply();
  window.addEventListener('pageshow', apply);
  window.addEventListener('storage', event => {
    if (!event.key || event.key === key) apply();
  });
})();</script>`;

const renderNavLink = (
  origin: string,
  activeNav: PublicPortalNavId,
  item: {id: PublicPortalNavId; href: string; label: string},
): string => {
  const active = activeNav === item.id;
  return `<a href="${escapeHtml(`${origin}${item.href}`)}"${active ? " aria-current=\"page\" data-active=\"true\"" : ""}>${escapeHtml(item.label)}</a>`;
};

export const renderPublicPortalDocument = (options: PublicPortalDocumentOptions): string => {
  const origin = normalizeOrigin(options.siteOrigin);
  const navItems: Array<{id: PublicPortalNavId; href: string; label: string}> = [
    {id: "home", href: "/", label: "홈"},
    {id: "search", href: "/search", label: "실종자 검색"},
    {id: "map", href: "/map", label: "실종자 지도"},
    {id: "public-reports", href: "/reports/public", label: "사용자 제보"},
    {id: "community", href: "/community", label: "소통"},
    {id: "news", href: "/news", label: "관련 뉴스"},
  ];
  const additionalItems: Array<{id: PublicPortalNavId | null; href: string; label: string}> = [
    {id: "missing", href: "/missing", label: "실종자 허브"},
    {id: "statistics", href: "/statistics", label: "공식 통계"},
    {id: null, href: "/impact", label: "공익성과"},
    {id: null, href: "/missing/long-term", label: "장기 실종자 명단"},
    {id: null, href: "/participate", label: "지역사회 참여"},
    {id: null, href: "/about/transparency", label: "운영 투명성"},
    {id: null, href: "/about/data", label: "데이터·방법론"},
    {id: null, href: "/accessibility", label: "화면·음성 설정"},
  ];
  const primaryNavigation = navItems.map((item) => renderNavLink(origin, options.activeNav, item)).join("");
  const additionalNavigation = additionalItems.map((item) => item.id
    ? renderNavLink(origin, options.activeNav, {...item, id: item.id})
    : `<a href="${escapeHtml(`${origin}${item.href}`)}">${escapeHtml(item.label)}</a>`).join("");
  const mobileNavigation = `${primaryNavigation}${additionalNavigation}<a href="${escapeHtml(`${origin}/reports/new`)}" data-accent="true">제보하기</a>`;
  const metadata = (options.hero.assurances || []).map(escapeHtml).join(" · ");
  const actions = (options.hero.actions || []).map((action) =>
    `<a href="${escapeHtml(action.href)}" data-variant="${escapeHtml(action.variant || "primary")}"${action.rel ? ` rel="${escapeHtml(action.rel)}"` : ""}>${escapeHtml(action.label)}</a>`
  ).join("");

  return `<!doctype html><html lang="ko"><head>${options.head}${displayPreferences}<script defer src="/portal-vitals.js" referrerpolicy="no-referrer"></script><link rel="stylesheet" href="${escapeHtml(`${origin}/portal-shell.css`)}" />${options.pageStyles ? `<style>${options.pageStyles}</style>` : ""}</head>
<body class="c-public-portal-page">
<a class="c-skip-link" href="#portal-main">본문 바로가기</a>
<header class="c-app-header" data-renderer="server"><div class="c-app-header__inner">
<a href="${escapeHtml(`${origin}/`)}" class="c-app-header__brand" aria-label="실종자 안전정보 현황으로 이동"><span class="c-app-header__brand-mark" aria-hidden="true">안전</span><span><strong>실종자 안전정보</strong><small>MissingAlert</small></span></a>
<nav class="c-app-header__primary" aria-label="주요 메뉴">${primaryNavigation}</nav>
<div class="c-app-header__actions"><details class="c-app-header__menu-wrap"><summary class="c-app-header__secondary-button"${["missing", "statistics"].includes(options.activeNav) ? ' data-active="true"' : ''}>더보기</summary><nav class="c-app-header__popover" aria-label="더보기 메뉴">${additionalNavigation}</nav></details><a class="c-app-header__report-button" href="${escapeHtml(`${origin}/reports/new`)}">제보하기</a><a class="c-app-header__login-button" href="${escapeHtml(`${origin}/profile`)}">로그인</a></div>
<details class="c-app-header__mobile-details"><summary class="c-app-header__mobile-toggle" aria-label="전체 메뉴"><span aria-hidden="true">☰</span></summary><div class="c-app-header__mobile-menu"><nav aria-label="모바일 전체 메뉴">${mobileNavigation}</nav><div class="c-app-header__mobile-account"><a href="${escapeHtml(`${origin}/profile`)}">로그인</a></div></div></details>
</div></header>${headerDisclosureScript}
<div class="c-portal-shell"><main id="portal-main" tabindex="-1" class="c-portal-main"><div class="c-portal-main__inner">
<header class="c-page-hero"><div class="c-page-hero__content"><nav class="c-breadcrumb" aria-label="현재 위치"><a href="${escapeHtml(`${origin}/`)}">홈</a><span aria-hidden="true">/</span><span aria-current="page">${escapeHtml(options.hero.title)}</span></nav><h1 class="c-page-hero__title">${escapeHtml(options.hero.title)}</h1>${options.hero.description ? `<p class="c-page-hero__description">${escapeHtml(options.hero.description)}</p>` : ""}${metadata ? `<p class="c-page-meta" aria-label="정보 제공 원칙">${metadata}</p>` : ""}</div>${actions ? `<div class="c-page-hero__side"><div class="c-page-hero__action">${actions}</div></div>` : ""}</header>
<div class="c-portal-content">${options.content}</div><footer class="c-portal-footer"><span>경찰청 공공데이터 기반 공개 정보</span><span><a href="${escapeHtml(`${origin}/privacy`)}">개인정보 처리방침</a> · 긴급신고 112 · 경찰민원 182</span></footer>
</div></main></div>${options.scripts || ""}</body></html>`;
};
