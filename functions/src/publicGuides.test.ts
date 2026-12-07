import {test} from "node:test";
import assert from "node:assert/strict";
import {buildGuideHtml, getPublicGuide, PUBLIC_GUIDES, PUBLIC_SITE_ORIGIN} from "./missingPersonSeo";

const additions = ["missing-adult", "missing-elderly", "fingerprint-registration", "missing-prevention"];

test("new guides are reachable from existing guidance and publish matching Korean steps and canonical URLs", () => {
  const incoming = new Set(PUBLIC_GUIDES.flatMap(guide => guide.relatedLinks.map(link => link.href)));
  for (const slug of additions) {
    const guide = getPublicGuide(slug)!;
    assert.ok(incoming.has("/guide/" + slug));
    const html = buildGuideHtml(guide);
    const canonical = PUBLIC_SITE_ORIGIN + "/guide/" + slug;
    assert.ok(html.includes('rel="canonical" href="' + canonical + '"'));
    const data = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)![1]);
    assert.equal(data.url, canonical);
    assert.equal(data.inLanguage, "ko-KR");
    assert.equal(data.dateModified, guide.reviewed);
    assert.deepEqual(data.step.map((step: {text: string}) => step.text), guide.steps);
    for (const step of guide.steps) assert.ok(html.includes("<li>" + step + "</li>"));
    for (const link of guide.relatedLinks.filter(link => link.href.startsWith("/guide/"))) {
      assert.ok(getPublicGuide(link.href.slice("/guide/".length)));
    }
    assert.ok(guide.sources?.length);
    for (const source of guide.sources!) {
      assert.match(source.href, /^https:\/\/(?:www\.safe182\.go\.kr|minwon24\.police\.go\.kr|www\.nid\.or\.kr)\//);
      assert.ok(html.includes(source.href));
    }
  }
});

test("urgent guides prioritize police contact, while fingerprint registration goes to the official service", () => {
  const render = (slug: string) => buildGuideHtml(getPublicGuide(slug)!);
  for (const slug of ["missing-adult", "missing-elderly"]) {
    const html = render(slug);
    assert.ok(html.indexOf('href="tel:112"') >= 0 && html.indexOf('href="tel:112"') < html.indexOf('<article class="seo-content f-guide">'));
  }
  assert.match(render("missing-adult"), /href="\/missing\/long-term"/);
  assert.match(render("missing-elderly"), /href="\/missing\/elderly"/);
  assert.match(render("missing-prevention"), /href="\/participate"/);
  const registration = render("fingerprint-registration");
  assert.match(registration, /href="https:\/\/www\.safe182\.go\.kr\/home\/dic\/dicaryBrowesWrap\.do"/);
  assert.match(registration, /MissingAlert에서는 지문을 등록하지 않습니다/);
  assert.doesNotMatch(registration, /type="file"/);
});
