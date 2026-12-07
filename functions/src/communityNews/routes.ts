import {Express, Request, RequestHandler, Response} from "express";
import {FieldPath, Firestore} from "firebase-admin/firestore";
import {sources, validFeed} from "./feed";
import {candidates, feeds, moderate, NewsError, stories} from "./service";

export function registerCommunityNews(app: Express, db: Firestore, adminOnly: RequestHandler[]) {
  const base = "/api/admin/community-news";
  const route = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler => async (req, res) => {
    res.set("Cache-Control", "private, no-store");
    try { await fn(req, res); }
    catch (err) {
      res.status(err instanceof NewsError ? err.status : 500).json({
        error: err instanceof NewsError ? err.message : "커뮤니티 소식을 처리하지 못했습니다.",
      });
    }
  };
  app.get(base + "/feeds", adminOnly, route(async (_, res) => {
    const docs = await db.getAll(...sources.map(source => db.collection(feeds).doc(source)));
    res.json({feeds: docs.map(d => ({source: d.id, urls: [], ...d.data()}))});
  }));
  app.put(base + "/feeds/:source", adminOnly, route(async (req, res) => {
    const {urls} = req.body || {};
    if (!sources.some(s => s === req.params.source) || !Array.isArray(urls) || urls.length > 5 || !urls.every(validFeed)) {
      throw new NewsError(400, "Google 알리미 RSS 주소를 수집처당 최대 5개 입력해 주세요.");
    }
    await db.collection(feeds).doc(req.params.source).set({urls: [...new Set(urls)]});
    res.sendStatus(204);
  }));
  app.get(base + "/queue", adminOnly, route(async (_, res) => {
    // Only pending candidates have this field. Resolving a row exposes the next one.
    const docs = await db.collection(candidates).orderBy("pendingAt", "asc").limit(50).get();
    res.json({items: docs.docs.map(d => {
      const {source, url, title, snippet, originalExcerpt, version, feedDate, firstSeen, storyId} = d.data();
      return {id: d.id, source, url, title, snippet, originalExcerpt, version, feedDate, firstSeen, storyId, unavailable: d.get("unavailable") === true};
    })});
  }));
  app.post(base + "/:id/review", adminOnly, route(async (req, res) => {
    await moderate(db, req.params.id, req.body, (req as Request & {user: {uid: string}}).user.uid);
    res.sendStatus(204);
  }));
  app.get("/api/community-news", route(async (req, res) => {
    let query = db.collection(stories).orderBy("latestDate", "desc").orderBy(FieldPath.documentId(), "desc");
    if (req.query.cursor !== undefined) {
      const match = String(req.query.cursor).match(/^(\d{4}-\d{2}-\d{2})[:](\w{64})$/);
      if (!match) throw new NewsError(400, "잘못된 페이지입니다.");
      query = query.startAfter(match[1], match[2]);
    }
    const docs = (await query.limit(21).get()).docs;
    const page = docs.slice(0, 20);
    const last = page[page.length - 1];
    res.json({stories: page.map(d => ({id: d.id, items: Object.values(d.get("items"))})),
      nextCursor: docs.length > 20 ? last.get("latestDate") + ":" + last.id : null});
  }));
}
