import axios from "axios";
import {FieldValue, Firestore} from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import {digest, Entry, readFeed, readOriginal, sources, validFeed} from "./feed";

export const candidates = "communityNewsCandidates";
export const stories = "communityNewsStories";
export const feeds = "communityNewsFeeds";
const remove = () => FieldValue.delete();
const hour = 3600000;
export class NewsError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export async function ingest(db: Firestore, entry: Entry, now = Date.now()) {
  const ref = db.collection(candidates).doc(digest(entry.url));
  const fingerprint = digest(JSON.stringify([entry.title, entry.snippet]));
  await db.runTransaction(async tx => {
    const old = (await tx.get(ref)).data();
    if (old?.feedDate && entry.feedDate && old.feedDate > entry.feedDate) return;
    if (old?.fingerprint === fingerprint) {
      if (entry.feedDate && (!old.feedDate || old.feedDate < entry.feedDate)) tx.update(ref, {feedDate: entry.feedDate});
      return;
    }
    const watch = !old && entry.source !== "theqoo" ? {nextCheck: now, watchUntil: now + 14 * 24 * hour} : {};
    tx.set(ref, {...entry, ...watch, fingerprint, firstSeen: old?.firstSeen ?? now,
      pendingAt: now, version: (old?.version || 0) + 1}, {merge: true});
  });
}

const fetchText = async (url: string, maxContentLength: number) => (await axios.get<string>(url, {
  timeout: 9000, maxRedirects: 0, maxContentLength, responseType: "text",
  headers: {"User-Agent": "MissingAlert/1.0"},
})).data;

async function checkOriginals(db: Firestore, now: number) {
  const due = await db.collection(candidates).where("nextCheck", "<=", now).orderBy("nextCheck").limit(18).get();
  for (const doc of due.docs) {
    const data = doc.data();
    if (data.watchUntil <= now) {
      await doc.ref.update({nextCheck: remove()});
      continue;
    }
    let body = "";
    let unavailable = false;
    try { body = readOriginal(data.source, await fetchText(data.url, 2 * 1024 * 1024)); }
    catch (err) {
      unavailable = axios.isAxiosError(err) && [404, 410].includes(err.response?.status);
    }
    await db.runTransaction(async tx => {
      const current = (await tx.get(doc.ref)).data();
      if (!current || current.nextCheck !== data.nextCheck) return;
      const update: Record<string, unknown> = {nextCheck: now + 6 * hour};
      if (unavailable && !current.unavailable) {
        update.unavailable = true;
        update.pendingAt = now;
        update.version = current.version + 1;
      }
      if (body && (digest(body) !== current.bodyHash || current.unavailable)) {
        update.unavailable = false;
        update.bodyHash = digest(body);
        update.originalExcerpt = body.slice(0, 2200);
        // The first successful read also needs review if an editor acted before it arrived.
        update.pendingAt = now;
        update.version = current.version + 1;
      }
      tx.update(doc.ref, update);
    });
  }
}

export async function collectCommunityNews(db: Firestore) {
  const failed: string[] = [];
  for (const source of sources) {
    const ref = db.collection(feeds).doc(source);
    const urls: string[] = (await ref.get()).get("urls") || [];
    if (!urls.length) continue;
    let count = 0;
    let errors = 0;
    for (const url of urls) {
      try {
        if (!validFeed(url)) throw new Error();
        const entries = readFeed(await fetchText(url, 1024 * 1024), source);
        for (const entry of entries) await ingest(db, entry);
        count += entries.length;
      } catch { errors++; }
    }
    await db.runTransaction(async tx => {
      const active = await tx.get(ref);
      if (JSON.stringify(active.get("urls")) === JSON.stringify(urls)) {
        tx.update(ref, {lastRun: Date.now(), count, errors});
      }
    });
    if (errors) failed.push(source);
  }
  await checkOriginals(db, Date.now());
  if (failed.length) {
    logger.warn("커뮤니티 RSS 일부 수집 실패", {sources: failed});
    throw new Error("커뮤니티 RSS 수집 실패: " + failed.join(", "));
  }
}

export type PublishedItem = {
  id: string; source: string; url: string; title: string; summary: string;
  kind: "initial" | "followup"; postDate: string; publishedAt: number;
};

export async function moderate(db: Firestore, id: string, input: any, uid: string) {
  if (!/^[a-f0-9]{64}$/.test(id)) throw new NewsError(400, "잘못된 글 번호입니다.");
  const {action, version} = input || {};
  if (!["publish", "reject", "withdraw"].includes(action)) throw new NewsError(400, "잘못된 요청입니다.");
  const ref = db.collection(candidates).doc(id);
  await db.runTransaction(async tx => {
    const data = (await tx.get(ref)).data();
    if (!data) throw new NewsError(404, "글을 찾을 수 없습니다.");
    if (action !== "withdraw" && (data.version !== version || !data.pendingAt)) {
      throw new NewsError(409, "원문 또는 검토 상태가 변경됐습니다. 목록을 다시 확인해 주세요.");
    }
    const audit = {reviewedBy: uid, reviewedAt: Date.now(), decision: action};
    if (action === "reject") {
      tx.update(ref, {...audit, pendingAt: remove()});
      return;
    }
    const storyId = data.storyId || input.storyId || id;
    if (typeof storyId !== "string" || !/^[a-f0-9]{64}$/.test(storyId)) throw new NewsError(400, "사건 선택을 확인해 주세요.");
    const story = db.collection(stories).doc(storyId);
    const existing = (await tx.get(story)).data();
    const items: Record<string, PublishedItem> = existing?.items || {};
    if (action === "withdraw") {
      if (!data.storyId || !items[id] || input.publishedAt !== items[id].publishedAt) {
        throw new NewsError(409, "게시 상태가 변경됐습니다. 다시 확인해 주세요.");
      }
      delete items[id];
      tx.update(ref, {...audit, storyId: remove(), pendingAt: audit.reviewedAt, version: data.version + 1});
    } else {
      if (storyId !== id && !existing) throw new NewsError(409, "선택한 사건을 다시 확인해 주세요.");
      const title = typeof input.title === "string" ? input.title.trim() : "";
      const summary = typeof input.summary === "string" ? input.summary.trim() : "";
      const postDate = input.postDate;
      if (!title || title.length > 120 || !summary || summary.length > 500 ||
          !["initial", "followup"].includes(input.kind) || typeof postDate !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(postDate) || !Number.isFinite(Date.parse(postDate)) ||
          new Date(postDate).toISOString().slice(0, 10) !== postDate) {
        throw new NewsError(400, "공개 제목, 요약, 원문 작성일과 소식 유형을 확인해 주세요.");
      }
      items[id] = {id, source: data.source, url: data.url, kind: input.kind, postDate,
        title, summary, publishedAt: audit.reviewedAt};
      tx.update(ref, {...audit, storyId, pendingAt: remove()});
    }
    const dates = Object.values(items).map(item => item.postDate);
    if (!dates.length) tx.delete(story);
    else tx.set(story, {items, latestDate: dates.sort().pop()});
  });
}
