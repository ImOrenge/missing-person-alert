import {createHash} from "node:crypto";
import {load} from "cheerio";
import {XMLParser, XMLValidator} from "fast-xml-parser";

export const sources = ["dcinside", "bobaedream", "theqoo"] as const;
export type Source = typeof sources[number];
export const digest = (s: string) => createHash("sha256").update(s).digest("hex");

export function validFeed(value: unknown): value is string {
  return typeof value === "string" && /^https:\/\/www\.google\.com\/alerts\/feeds\/\d+\/\d+$/.test(value);
}

export function postUrl(source: Source, value: string): string | undefined {
  try {
    let url = new URL(value);
    if (url.hostname === "www.google.com" && url.pathname === "/url") {
      url = new URL(url.searchParams.get("url") || url.searchParams.get("q") || "");
    }
    if (!["http:", "https:"].includes(url.protocol) || url.port || url.username || url.password) return;
    const host = url.hostname;
    const path = url.pathname;
    const q = url.searchParams;
    if (source === "dcinside" && ["gall.dcinside.com", "m.dcinside.com"].includes(host)) {
      const mobile = path.match(/^\/board\/(missing2009|dcbest)\/(\d+)\/?$/);
      const [board, no] = mobile ? mobile.slice(1) : [q.get("id"), q.get("no")];
      if ((mobile || /^\/board\/view\/?$/.test(path)) && ["missing2009", "dcbest"].includes(board) && /^\d+$/.test(no)) {
        return "https://gall.dcinside.com/board/view/?id=" + board + "&no=" + no;
      }
    }
    if (source === "bobaedream" && /^(?:(?:www\d*|m|good|partner)\.)?bobaedream\.co\.kr$/.test(host)) {
      const mobile = path.match(/^\/board\/bbs_view\/(freeb|best)\/(\d+)(?:\/|$)/);
      const [board, no] = mobile ? mobile.slice(1) : [q.get("code"), q.get("No")];
      if ((mobile || ["/view", "/view.php", "/board/bulletin/view.php"].includes(path)) &&
          ["freeb", "best"].includes(board) && /^\d+$/.test(no)) {
        return "https://www.bobaedream.co.kr/view?code=" + board + "&No=" + no;
      }
    }
    if (source === "theqoo" && ["theqoo.net", "www.theqoo.net"].includes(host)) {
      const no = path.match(/^\/square\/(\d+)\/?$/)?.[1] ||
        (["/", "/index.php"].includes(path) && q.get("mid") === "square" && q.get("document_srl"));
      if (no && /^\d+$/.test(no)) return "https://theqoo.net/square/" + no;
    }
  } catch { /* Malformed links are ignored individually. */ }
}

function plain(value: unknown): string {
  const html = typeof value === "string" ? value : value?.["#text"] || "";
  return load(String(html), null, false).text().replace(/\s+/g, " ").trim();
}

export interface Entry {
  source: Source; url: string; title: string; snippet: string; feedDate: string | null;
}

export function readFeed(xml: string, source: Source): Entry[] {
  if (/<!DOCTYPE/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error("피드 XML 형식 오류");
  const parsed = new XMLParser({ignoreAttributes: false, parseTagValue: false, removeNSPrefix: true}).parse(xml);
  const atom = parsed.feed !== undefined;
  if (!atom && !parsed.rss?.channel) throw new Error("Atom/RSS 피드가 아닙니다");
  const rows = (atom ? parsed.feed.entry : parsed.rss.channel.item) || [];
  const entries: Entry[] = [];
  for (const row of Array.isArray(rows) ? rows : [rows]) {
    const links = Array.isArray(row.link) ? row.link : [row.link];
    const link = links.find(l => typeof l === "string" || (l && (!l["@_rel"] || l["@_rel"] === "alternate")));
    const url = postUrl(source, typeof link === "string" ? link : link?.["@_href"]);
    const title = plain(row.title).slice(0, 400);
    if (!url || !title) continue;
    const date = Date.parse(row.updated || row.published || row.pubDate || "");
    entries.push({source, url, title, snippet: plain(row.content || row.summary || row.description).slice(0, 1500),
      feedDate: Number.isFinite(date) ? new Date(date).toISOString() : null});
  }
  return entries;
}

export function readOriginal(source: Source, html: string): string {
  const $ = load(html);
  const body = $(source === "dcinside" ? ".writing_view_box" : ".bodyCont").first();
  body.find("script,style,iframe").remove();
  body.find("br").replaceWith(" ");
  return body.text().replace(/\s+/g, " ").trim();
}
