import {publicSyncHealth} from "./syncHealth";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import type {RequestHandler} from "express";
import {getPublicRegionForAddress, isMissingPersonWithinDays, PUBLIC_REGIONS, PublicMissingPerson} from "./missingPersonSeo";

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const date = new Intl.DateTimeFormat("ko-KR", {dateStyle: "medium", timeZone: "Asia/Seoul"});
const time = new Intl.DateTimeFormat("ko-KR", {dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul"});

// The loader supplies only public, indexable records in descending occurrence order.
export function renderHomeSnapshot(persons: PublicMissingPerson[], now = new Date(), checkedAt: Date | null = null,
  health = publicSyncHealth({lastCheckedAt: checkedAt}, now.getTime())): string {
  const counts = new Map<string, number>();
  let latest = 0;
  for (const person of persons) {
    const region = getPublicRegionForAddress(person.address);
    if (region) counts.set(region.slug, (counts.get(region.slug) || 0) + 1);
    latest = Math.max(latest, person.updatedAt?.getTime() || 0);
  }
  const within = (days: number) => persons.filter(p => isMissingPersonWithinDays(p, days, now)).length;
  const rows = persons.slice(0, 6).map(p =>
    `<li><a href="/missing/${encodeURIComponent(p.id)}">${escape(p.name)}</a> · ${p.missingDate ? date.format(new Date(p.missingDate)) : "실종일 미상"} · ${escape(p.address)}<br>${escape((p.clothes || p.description).slice(0, 90))}</li>`).join("");
  return `<section><h2>공개 수색 중 ${persons.length.toLocaleString("ko-KR")}건</h2>
    <p>실종일 기준 최근 7일 ${within(7)}건 · 최근 30일 ${within(30)}건</p>
    <p role="status" data-sync-status="${health.status}">${escape(health.message)}
      ${health.status === "healthy" ? "" : '<a href="https://www.safe182.go.kr/">안전Dream에서 확인</a>'}</p>
    <p><a href="/about/data">경찰청 안전Dream 공개 정보</a> · 마지막 전체 확인 ${health.completeAt ? time.format(new Date(health.completeAt)) : "기록 없음"}
      · 공개 자료 중 가장 최근 변경 ${latest ? time.format(latest) : "확인 중"} (한국 시간)</p>
    <h2>실종일이 최근인 공개 수색 정보</h2>${rows ? "<ul>" + rows + "</ul>" : "<p>현재 공개된 수색 정보가 없습니다.</p>"}
    <h2>전국 지역별 실종자 현황</h2><nav class="static-home-links" aria-label="시·도별 실종자">${PUBLIC_REGIONS.map(r =>
    `<a href="/missing/region/${r.slug}">${r.name} ${counts.get(r.slug) || 0}건</a>`).join("")}</nav>
    <p>지역을 확인할 수 없는 사건은 전국 합계에만 포함합니다.</p>
    <a href="/statistics">연도별 실종 신고 통계</a> · <a href="/guide/missing-alert-message">실종경보문자 확인 방법</a> · <a href="tel:112">긴급 신고 112</a></section>`;
}

export const servePublicHome = (load: () => Promise<{persons: PublicMissingPerson[]; checkedAt: Date | null; health?: ReturnType<typeof publicSyncHealth>}>): RequestHandler => async (_req, res) => {
  const template = readFileSync(join(__dirname, "home-template.html"), "utf8");
  res.set("Cache-Control", "private, no-store");
  let snapshot: string;
  try {
    const {persons, checkedAt, health} = await load();
    snapshot = renderHomeSnapshot(persons, new Date(), checkedAt, health);
  } catch {
    // Keep the app usable without publishing false zero counts during an outage.
    res.status(503).set("Retry-After", "60");
    snapshot = '<p>공개 현황을 일시적으로 불러오지 못했습니다. <a href="https://www.safe182.go.kr/">안전Dream에서 확인해 주세요.</a></p>';
  }
  res.type("html").send(template.replace('<div id="public-snapshot"></div>', () => snapshot));
};
