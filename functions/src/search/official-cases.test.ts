import {test} from "node:test";
import assert from "node:assert/strict";
import type {AddressInfo} from "node:net";
import express from "express";
import {appearance} from "./appearance";
import {regionMatches, caseMatchScore} from "./case-match";
import {matchesFinder, missingDay, parseFinder, projectFinder, scoreFinderQuery} from "./official-cases";
import {registerPublicSearchRoutes} from "./routes";

const fixture = {
  source: "api",
  status: "active",
  seoVisible: true,
  visibility: {public: true, searchable: true},
  name: "김예시",
  age: 12,
  currentAge: 15,
  gender: "F",
  missingDate: "2022-06-04T00:00:00Z",
  location: {address: "서울특별시 강남구 민감주소 103호", lat: 37, lng: 127},
  description: "흰 셔츠에 네이비 바지. 안경, 검정 가방. 마스크 미착용",
  contact: "민감연락처",
  photo: "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=1",
};
test("official projection excludes precise location, source narrative, unknown photo hosts and closed cases", () => {
  const row = projectFinder("1", fixture)!;
  assert.equal(row.item.region, "서울특별시 강남구");
  assert.equal(row.item.age, 15);
  assert.equal(row.item.photoUrl, "/api/public/case-photo/1");
  assert.doesNotMatch(JSON.stringify(row.item), /민감|103호|마스크|lat|contact/);
  assert.equal(projectFinder("2", fixture)?.item.photoUrl, null);
  assert.equal(projectFinder("1", {...fixture, visibility: {photo: false}})?.item.photoUrl, null);
  for (const change of [
    {source: "user"},
    {status: "found"},
    {seoVisible: false},
    {visibility: {public: false}},
    {visibility: {searchable: false}},
  ]) {
    assert.equal(projectFinder("1", {...fixture, ...change}), null);
  }
});
test("labels, colour before garment, jeans, accessory negation and unrelated colours", () => {
  assert.deepEqual(appearance("상의: 검정 / 하의: 흰색 / 빨간 모자").features, ["상의 검정", "하의 흰색", "모자"]);
  assert.deepEqual(appearance("노란 상의 파란 하의, 안경 없음").features, ["상의 노랑", "하의 파랑"]);
  assert.deepEqual(appearance("빨간 패딩, 하의 청바지, 흰 운동화, 백팩").features, [
    "상의 빨강",
    "하의 파랑",
    "가방",
  ]);
  assert.deepEqual(appearance("검은 청바지, 갈색 머리, 모자 미착용").features, ["하의 검정"]);
  assert.deepEqual(appearance("신발 흰색, 모자 빨간색, 안경 착용 여부 불명").features, ["모자"]);
});
test("combine name initials, region, gender, current age, clothes and multiple accessories", () => {
  const row = projectFinder("1", fixture)!;
  const filter = parseFinder({
    q: "ㄱㅇㅅ 강남",
    region: "seoul",
    gender: "F",
    ageGroup: "teen",
    topColor: "white",
    bottomColor: "navy",
    accessories: ["bag", "glasses"],
  })!;
  assert.equal(matchesFinder(row, filter), true);
  for (const change of [
    {q: "민감주소"},
    {gender: "M"},
    {ageGroup: "child"},
    {topColor: "black"},
    {region: "busan"},
    {accessories: ["mask"]},
  ]) {
    assert.equal(matchesFinder(row, parseFinder({...filter, q: "", ...change})!), false);
  }
});
test("HTTP exact lookup bypasses index, pagination reuses index and live reads prevent stale publication", async (t) => {
  const docs = new Map<string, any>([
    ["1", fixture],
    ["2", {...fixture, missingDate: "2020-01-01"}],
    ["3", {...fixture, missingDate: "2019-01-01"}],
  ]);
  let scans = 0, revision = 1;
  const snap = (id: string) => ({id, data: () => docs.get(id)});
  const db = {
    doc: () => ({get: async () => ({data: () => ({publicationChangedAt: {toMillis: () => revision}})})}),
    collection: () => ({
      doc: (id: string) => id,
      where() {
        return this;
      },
      select() {
        return this;
      },
      orderBy() {
        return this;
      },
      limit() {
        return this;
      },
      async get() {
        scans++;
        return {size: docs.size, docs: [...docs.keys()].map(snap)};
      },
    }),
    getAll: async (...args: string[]) => args.slice(0, -1).map(snap),
  };
  const app = express();
  app.use(express.json());
  registerPublicSearchRoutes(app, db as any);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => {
    server.close();
  });
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const url = "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/search/official-cases";
  const post = (body: any) =>
    fetch(url, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
  const lookup = async (body: any) => (await (await post(body)).json()) as any;
  for (const bad of [
    {id: "a/b"},
    {region: "bad"},
    {page: 0},
    {sort: "random"},
    {dateFrom: "2025-02-29"},
    {dateTo: 20240101},
    {dateFrom: "2024-10-02", dateTo: "2024-10-01"},
    {size: 25},
    {q: "010-1234-1234"},
    {topColor: "other"},
    {accessories: ["invalid"]},
  ]) {
    assert.equal((await post(bad)).status, 400);
  }
  const response = await post({id: "1"});
  assert.match(response.headers.get("cache-control")!, /no-store/);
  assert.equal(((await response.json()) as any).items[0].id, "1");
  assert.equal(scans, 0);
  assert.equal((await lookup({size: 1})).hasMore, true);
  assert.equal((await lookup({size: 1, page: 2})).items[0].id, "2");
  docs.set("1", {...fixture, visibility: {public: false}});
  assert.deepEqual((await lookup({id: "1"})).items, []);
  assert.equal((await lookup({size: 1})).items[0].id, "2");
  docs.delete("2");
  assert.deepEqual(
    (await lookup({})).items.map((item: any) => item.id),
    ["3"],
  );
  assert.equal(scans, 1);
  docs.set("4", {...fixture, name: "김예", missingDate: "2010-01-01"});
  docs.set("5", {...fixture, name: "김 예", missingDate: "2010-01-01"});
  revision++;
  const exact = await lookup({q:"김 예", size:1, sort:"relevance"});
  assert.equal(scans, 2);
  assert.equal(exact.items[0].id, "4");
  assert.equal(exact.total, 3);
  assert.equal((await lookup({q:"김 예", size:1, page:2})).items[0].id, "5");
  assert.equal((await lookup({q:"김 예", sort:"date"})).items[0].id, "3");
  const combined = await lookup({q:"서울시 강남 배낭", dateFrom:"2010-01-01", dateTo:"2010-01-01",
    gender:"F", ageGroup:"teen", topColor:"white", bottomColor:"navy", accessories:["glasses"]});
  assert.deepEqual(combined.items.map((item:any) => item.id), ["4","5"]);
  assert.equal(combined.hasMore, false);
  assert.doesNotMatch(JSON.stringify(combined), /민감|원문|미착용/);
});

test("Korean calendar date boundaries work for date-only values, instants and Firestore timestamps", () => {
  assert.equal(missingDay("2024-02-29"), "2024-02-29");
  assert.equal(missingDay("2024-02-29T14:59:59.999Z"), "2024-02-29");
  assert.equal(missingDay("2024-02-29T15:00:00Z"), "2024-03-01");
  assert.equal(missingDay({toDate: () => new Date("2024-12-31T23:00:00Z")}), "2025-01-01");
  assert.equal(missingDay("2025-02-29T12:00:00Z"), null);
  const unknown = projectFinder("1", {...fixture, missingDate:null})!;
  assert.equal(matchesFinder(unknown, parseFinder({})!), true);
  assert.equal(matchesFinder(unknown, parseFinder({dateTo:"2026-01-01"})!), false);
});

test("combined names, initials, province aliases and clothing synonyms match without exposing raw data", () => {
  const row = projectFinder("1", {...fixture, name:"김 예 시", currentAge:"15", location:{address:"대한민국 서울시 강남구 민감주소"}})!;
  assert.equal(row.item.region, "서울특별시 강남구");
  assert.equal(row.ageGroup, "teen");
  for (const query of ["김예시", "김 예시", "예시", "ㄱ ㅇ ㅅ", "서울강남구 ㄱㅇ", "서울특별시 강남 흰색 상의", "하얀셔츠 곤색 팬츠 배낭"]) {
    assert.ok(scoreFinderQuery(row, query) > 0, query);
  }
  for (const query of ["부산 김예시", "마스크", "남색 상의", "민감주소"]) {
    assert.equal(scoreFinderQuery(row, query), 0, query);
  }
  assert.equal(scoreFinderQuery(projectFinder("1", {...fixture, name:"김수예시"})!, "김 예시"), 0);
  assert.ok(caseMatchScore("seoul", {name:"서울특별시 발표"}));
  assert.ok(caseMatchScore("충북", {name:"실종 신고", extra:"충청북도 지역 공개 소식"}));
  assert.ok(scoreFinderQuery(row, "김예시") > scoreFinderQuery(row, "김예"));
  assert.equal(matchesFinder(row, parseFinder({region:"서울시"})!), true);
  assert.equal(regionMatches("전라북도 전주", "전북특별자치도 전주시"), true);
  assert.equal(regionMatches("경기수원영통", "경기도 수원시 영통구"), true);
  assert.equal(regionMatches("충남", "충청북도 청주시"), false);
  assert.equal(caseMatchScore("안경", {name:"김예시", appearance:"안경을 쓰지 않음"}), 0);
  assert.ok(caseMatchScore("블랙 재킷", {name:"김예시", appearance:"긴 설명 ".repeat(60)+"까만 자켓"}) > 0);
});
