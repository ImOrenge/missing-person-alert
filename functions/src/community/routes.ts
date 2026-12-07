import * as admin from "firebase-admin";
import {Timestamp} from "firebase-admin/firestore";
import {Express, NextFunction, Request, Response} from "express";
import {isPublicOfficialMissingPerson} from "../publicMissingPersons";
import {MissingPersonComment} from "../types/missingPersonComments";
import {
  collaborationItemTimestamp,
  communityKinds,
  isCommunityKind,
  isDocumentId,
  normalizePublicNickname,
  projectThreads,
  PublicCaseCollaborationPreview,
  PublicCaseCollaborationSummary,
  PublicCollaborationItem,
  PublicCommunityKind,
  toPublicCommunityPost,
  toPublicVerifiedSighting,
} from "./contracts";

type AuthedRequest = Request & {user?: admin.auth.DecodedIdToken};

const COMMENT_COLLECTION = "missingPersonComments";
const PUBLIC_REPORT_COLLECTION = "publicReports";
const MAX_SCAN_SIZE = 200;
const MAX_SUMMARY_CASES = 12;

const isAdminUser = (user?: admin.auth.DecodedIdToken | null): boolean => !!user &&
  ["reportModerator", "seniorModerator", "agencyOperator", "privacyOfficer", "systemAdmin"]
    .some((claim) => (user as Record<string, unknown>)[claim] === true);

const optionalAuth = async (req: AuthedRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (authHeader?.startsWith("Bearer ")) {
    try {
      req.user = await admin.auth().verifyIdToken(authHeader.slice("Bearer ".length));
    } catch {
      req.user = undefined;
    }
  }
  next();
};

const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({success: false, error: "인증이 필요합니다"});
  }
  try {
    req.user = await admin.auth().verifyIdToken(authHeader.slice("Bearer ".length));
    return next();
  } catch {
    return res.status(401).json({success: false, error: "인증 토큰이 유효하지 않습니다"});
  }
};

const publicCaseEligible = (data: Record<string, any> | undefined): boolean =>
  !!data && isPublicOfficialMissingPerson(data) && data.visibility?.public !== false;

const loadEligibleCaseIds = async (
  db: admin.firestore.Firestore,
  caseIds: string[],
): Promise<Set<string>> => {
  const unique = Array.from(new Set(caseIds.filter(isDocumentId)));
  if (unique.length === 0) return new Set();
  const snapshots = await db.getAll(...unique.map((caseId) => db.collection("missingPersons").doc(caseId)));
  return new Set(snapshots.filter((snapshot) => snapshot.exists && publicCaseEligible(snapshot.data())).map((snapshot) => snapshot.id));
};

const asComment = (document: admin.firestore.DocumentSnapshot): MissingPersonComment => ({
  ...(document.data() as MissingPersonComment),
  commentId: document.id,
});

const loadComments = async (
  db: admin.firestore.Firestore,
  caseId: string | null,
  order: "latest" | "popular",
  rootsOnly = false,
): Promise<admin.firestore.QuerySnapshot> => {
  let query: admin.firestore.Query = db.collection(COMMENT_COLLECTION);
  if (caseId) query = query.where("missingPersonId", "==", caseId);
  if (rootsOnly) query = query.where("parentCommentId", "==", null);
  query = order === "popular"
    ? query.orderBy("likes", "desc").orderBy("createdAt", "desc")
    : query.orderBy("createdAt", "desc");
  return query.limit(MAX_SCAN_SIZE).get();
};

const loadReports = async (
  db: admin.firestore.Firestore,
  caseId: string | null,
): Promise<admin.firestore.QuerySnapshot> => {
  let query: admin.firestore.Query = db.collection(PUBLIC_REPORT_COLLECTION);
  if (caseId) query = query.where("caseId", "==", caseId);
  return query.limit(MAX_SCAN_SIZE).get();
};

const compareItems = (order: "latest" | "popular") => (left: PublicCollaborationItem, right: PublicCollaborationItem) => {
  if (order === "popular") {
    const leftLikes = left.kind === "verified_sighting" ? 0 : left.likeCount;
    const rightLikes = right.kind === "verified_sighting" ? 0 : right.likeCount;
    if (leftLikes !== rightLikes) return rightLikes - leftLikes;
  }
  return collaborationItemTimestamp(right) - collaborationItemTimestamp(left) || right.id.localeCompare(left.id);
};

const parseKinds = (value: unknown): Set<PublicCommunityKind | "verified_sighting"> => {
  if (isCommunityKind(value) || value === "verified_sighting") return new Set([value]);
  return new Set([...communityKinds, "verified_sighting"]);
};

const buildFeed = async (
  db: admin.firestore.Firestore,
  options: {
    caseId: string | null;
    order: "latest" | "popular";
    kinds: Set<PublicCommunityKind | "verified_sighting">;
    viewer?: admin.auth.DecodedIdToken;
    board: boolean;
  },
): Promise<PublicCollaborationItem[]> => {
  const discussions = communityKinds.some((kind) => options.kinds.has(kind));
  const [commentSnapshot, reportSnapshot, roots] = await Promise.all([
    discussions
      ? loadComments(db, options.caseId, options.board ? "latest" : options.order)
      : Promise.resolve(null),
    options.kinds.has("verified_sighting")
      ? loadReports(db, options.caseId)
      : Promise.resolve(null),
    // A busy discussion must not displace every top-level post from the scan.
    discussions && options.board ? loadComments(db, options.caseId, options.order, true) : null,
  ]);
  const byId = new Map([...(commentSnapshot?.docs || []), ...(roots?.docs || [])].map((doc) => [doc.id, asComment(doc)]));
  const comments = Array.from(byId.values());
  const reports = reportSnapshot?.docs.map((document) => ({id: document.id, data: document.data()})) || [];
  const eligibleCaseIds = await loadEligibleCaseIds(db, [
    ...comments.map((comment) => comment.missingPersonId),
    ...reports.map((report) => String(report.data.caseId || "")),
  ]);
  const viewer = options.viewer ? {uid: options.viewer.uid, isAdmin: isAdminUser(options.viewer)} : undefined;
  return [
    ...projectThreads(comments, viewer).filter((item) =>
      (!item.caseId || eligibleCaseIds.has(item.caseId)) && options.kinds.has(item.kind)),
    ...reports.flatMap((report) => {
      const item = toPublicVerifiedSighting(report.id, report.data);
      return item && eligibleCaseIds.has(item.caseId) ? [item] : [];
    }),
  ].sort(compareItems(options.order));
};

const loadThread = async (db: admin.firestore.Firestore, id: string, user?: admin.auth.DecodedIdToken) => {
  if (!isDocumentId(id)) return null;
  const viewer = user ? {uid: user.uid, isAdmin: isAdminUser(user)} : undefined;
  const comments = db.collection(COMMENT_COLLECTION);
  const target = await comments.doc(id).get();
  if (!target.exists) {
    const report = await db.collection(PUBLIC_REPORT_COLLECTION).doc(id).get();
    const item = report.exists ? toPublicVerifiedSighting(id, report.data()!) : null;
    if (!item || !(await loadEligibleCaseIds(db, [item.caseId])).has(item.caseId)) return null;
    return {item, replies: []};
  }

  const selected = toPublicCommunityPost(asComment(target), viewer);
  if (!selected) return null;
  const root = selected.parentId ? await comments.doc(selected.parentId).get() : target;
  const item = root.exists ? toPublicCommunityPost(asComment(root), viewer) : null;
  if (!item || item.parentId || item.caseId !== selected.caseId) return null;
  if (item.caseId && !(await loadEligibleCaseIds(db, [item.caseId])).has(item.caseId)) return null;
  const children = await comments.where("parentCommentId", "==", item.id).get();
  const replies = children.docs.flatMap((document) => {
    const reply = toPublicCommunityPost(asComment(document), viewer);
    return reply && reply.caseId === item.caseId ? [reply] : [];
  }).sort((a, b) => collaborationItemTimestamp(a) - collaborationItemTimestamp(b) || a.id.localeCompare(b.id));
  if (selected.parentId && !replies.some((reply) => reply.id === id)) return null;
  return {item: {...item, replyCount: replies.length}, replies};
};

const buildCaseCollaborationPreview = async (
  db: admin.firestore.Firestore,
  caseId: string,
  itemLimit: number,
  assumeEligible: boolean,
): Promise<PublicCaseCollaborationPreview> => {
  const eligible = assumeEligible || (await loadEligibleCaseIds(db, [caseId])).has(caseId);
  if (!eligible) {
    const summary: PublicCaseCollaborationSummary = {
      caseId,
      questionCount: 0,
      freeCount: 0,
      infoCount: 0,
      supportCount: 0,
      verifiedSightingCount: 0,
      latestActivityAt: null,
      capped: false,
    };
    return {summary, latestItems: [], capped: false};
  }

  const [commentSnapshot, reportSnapshot] = await Promise.all([
    loadComments(db, caseId, "latest"),
    loadReports(db, caseId),
  ]);
  const discussionItems = projectThreads(commentSnapshot.docs.map(asComment));
  const verifiedItems = reportSnapshot.docs.flatMap((document) => {
    const item = toPublicVerifiedSighting(document.id, document.data());
    return item ? [item] : [];
  });
  const allItems: PublicCollaborationItem[] = [...discussionItems, ...verifiedItems];
  const capped = commentSnapshot.size >= MAX_SCAN_SIZE || reportSnapshot.size >= MAX_SCAN_SIZE;
  const summary: PublicCaseCollaborationSummary = {
    caseId,
    questionCount: discussionItems.filter((item) => !item.parentId && item.kind === "question").length,
    freeCount: discussionItems.filter((item) => !item.parentId && item.kind === "free").length,
    infoCount: discussionItems.filter((item) => !item.parentId && item.kind === "info").length,
    supportCount: discussionItems.filter((item) => !item.parentId && item.kind === "support").length,
    verifiedSightingCount: verifiedItems.length,
    latestActivityAt: [...allItems].sort(compareItems("latest"))[0]?.createdAt || null,
    capped,
  };
  const latestItems = allItems
    .filter((item) => item.kind === "verified_sighting" || !item.parentId)
    .sort(compareItems("latest"))
    .slice(0, Math.max(0, itemLimit));

  return {summary, latestItems, capped};
};

export const loadPublicCaseCollaborationPreview = async (
  db: admin.firestore.Firestore,
  caseId: string,
  itemLimit = 3,
): Promise<PublicCaseCollaborationPreview> =>
  buildCaseCollaborationPreview(db, caseId.trim().slice(0, 200), itemLimit, false);

export const registerCommunityRoutes = (
  app: Express,
  db: admin.firestore.Firestore,
): void => {
  app.get("/api/v2/community/feed", optionalAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const caseId = typeof req.query.caseId === "string" ? req.query.caseId.trim().slice(0, 200) : null;
      const order = req.query.order === "popular" ? "popular" : "latest";
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
      const cursorTimestamp = typeof req.query.cursor === "string" ? Date.parse(req.query.cursor) : NaN;
      const board = req.query.board === "true";
      const items = await buildFeed(db, {caseId, order, kinds: parseKinds(req.query.kind), viewer: req.user, board});
      const visible = board
        ? items.filter((item) => item.kind === "verified_sighting" || !item.parentId)
        : items;
      const afterCursor = Number.isFinite(cursorTimestamp)
        ? visible.filter((item) => collaborationItemTimestamp(item) < cursorTimestamp)
        : visible;
      const page = afterCursor.slice(0, limit);
      const nextCursor = afterCursor.length > limit && page.length > 0 ? page[page.length - 1].createdAt : null;
      res.set("Cache-Control", req.user ? "private, no-store" : "public, max-age=0, s-maxage=15, must-revalidate");
      const recentReplies = board ? items.filter((item) => item.kind !== "verified_sighting" && item.parentId)
        .sort(compareItems("latest")).slice(0, 4) : [];
      return res.json({success: true, items: [...page, ...recentReplies], nextCursor, capped: items.length >= MAX_SCAN_SIZE});
    } catch (error) {
      console.error("community-v2-feed-failed", error);
      return res.status(500).json({success: false, error: "소통 피드를 불러오지 못했습니다"});
    }
  });

  app.get("/api/v2/community/posts/:id", optionalAuth, async (req: AuthedRequest, res: Response) => {
    res.set("Cache-Control", "private, no-store");
    try {
      const thread = await loadThread(db, req.params.id, req.user);
      if (!thread) return res.status(404).json({success: false, error: "공개된 게시글을 찾을 수 없습니다"});
      return res.json({success: true, ...thread});
    } catch (error) {
      console.error("community-detail-failed", error);
      return res.status(500).json({success: false, error: "게시글을 불러오지 못했습니다"});
    }
  });

  app.get("/api/v2/community/case-summaries", async (req: Request, res: Response) => {
    try {
      const requested = typeof req.query.caseIds === "string"
        ? Array.from(new Set(req.query.caseIds.split(",").map((value) => value.trim()).filter(Boolean)))
        : [];
      if (requested.length === 0) return res.status(400).json({success: false, error: "caseIds가 필요합니다"});
      if (requested.length > MAX_SUMMARY_CASES) return res.status(400).json({success: false, error: `caseIds는 최대 ${MAX_SUMMARY_CASES}개까지 조회할 수 있습니다`});
      const eligible = await loadEligibleCaseIds(db, requested);
      const rows = await Promise.all(requested
        .filter((caseId) => eligible.has(caseId))
        .map((caseId) => buildCaseCollaborationPreview(db, caseId, 2, true)));
      const summaries = rows.map((row) => row.summary);
      const latestItems = rows.flatMap((row) => row.latestItems).sort(compareItems("latest")).slice(0, 2);
      res.set("Cache-Control", "public, max-age=0, s-maxage=15, must-revalidate");
      return res.json({success: true, summaries, latestItems});
    } catch (error) {
      console.error("community-case-summaries-failed", error);
      return res.status(500).json({success: false, error: "사건별 소통 현황을 불러오지 못했습니다"});
    }
  });

  app.get("/api/v2/community/profile", requireAuth, async (req: AuthedRequest, res: Response) => {
    const snapshot = await db.collection("users").doc(req.user!.uid).get();
    return res.set("Cache-Control", "private, no-store").json({
      success: true,
      publicNickname: normalizePublicNickname(snapshot.data()?.publicNickname),
    });
  });

  app.patch("/api/v2/community/profile", requireAuth, async (req: AuthedRequest, res: Response) => {
    const publicNickname = normalizePublicNickname(req.body?.publicNickname);
    if (!publicNickname) {
      return res.status(400).json({success: false, error: "공개 별명은 개인정보 없이 2~20자로 입력해 주세요"});
    }
    await db.collection("users").doc(req.user!.uid).set({
      publicNickname,
      publicNicknameUpdatedAt: Timestamp.now(),
    }, {merge: true});
    return res.set("Cache-Control", "private, no-store").json({success: true, publicNickname});
  });
};
