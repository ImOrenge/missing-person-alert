import assert from "node:assert/strict";
import {describe, test} from "node:test";
import {
  findUnsafePublicText,
  normalizeCommunityTitle,
  normalizePublicNickname,
  projectThreads,
  toPublicCommunityPost,
  toPublicVerifiedSighting,
} from "./contracts";

const baseComment = {
  commentId: "comment-1",
  missingPersonId: "case-1",
  userId: "private-uid",
  nickname: "안전 별명",
  isAnonymous: false,
  content: "공개 가능한 문의 내용입니다.",
  type: "question" as const,
  parentCommentId: null,
  imageUrls: ["https://storage.example/private-uid/photo.jpg"],
  replyCount: 2,
  createdAt: {seconds: 1_700_000_000},
  updatedAt: {seconds: 1_700_000_100},
  likes: 3,
  likedBy: ["viewer-1"],
  isEdited: true,
  isDeleted: false,
  reported: true,
  reportCount: 2,
  reportedBy: ["reporter-uid"],
  isHidden: false,
} as any;

describe("public community projection", () => {
  test("requires an explicit standalone marker and protects titles", () => {
    const post = {...baseComment, missingPersonId: "", title: "  함께   찾기  ", type: "free"};
    assert.equal(toPublicCommunityPost(post), null);
    assert.equal(toPublicCommunityPost({...post, standalone: true})?.title, "함께 찾기");
    assert.equal(toPublicCommunityPost({...post, standalone: true, type: "info"})?.caseId, "");
    assert.equal(toPublicCommunityPost({...baseComment, standalone: true}), null);
    assert.equal(toPublicCommunityPost({...baseComment, title: "person@example.com"}), null);
    assert.equal(toPublicCommunityPost({...baseComment, missingPersonId: "nested/doc/id"}), null);
  });

  test("omits cross-case replies and replies whose parent is hidden or missing", () => {
    const reply = {...baseComment, commentId: "reply", parentCommentId: baseComment.commentId};
    assert.equal(projectThreads([baseComment, reply]).length, 2);
    assert.equal(projectThreads([{...baseComment, isHidden: true}, reply]).length, 0);
    assert.equal(projectThreads([reply]).length, 0);
    assert.equal(projectThreads([baseComment, {...reply, missingPersonId: "other"}]).length, 1);
  });

  test("exposes only the public DTO and computed viewer state", () => {
    const projected = toPublicCommunityPost(baseComment, {uid: "viewer-1"});
    assert.ok(projected);
    assert.deepEqual(Object.keys(projected!).sort(), [
      "authorLabel", "caseId", "content", "createdAt", "edited", "id", "kind",
      "likeCount", "parentId", "replyCount", "updatedAt", "viewer",
    ].sort());
    assert.deepEqual(projected!.viewer, {liked: true, canEdit: false});
    assert.equal("userId" in projected!, false);
    assert.equal("imageUrls" in projected!, false);
    assert.equal("reportedBy" in projected!, false);
  });

  test("removes sightings, hidden posts, and unsafe legacy nicknames", () => {
    assert.equal(toPublicCommunityPost({...baseComment, type: "sighting"}), null);
    assert.equal(toPublicCommunityPost({...baseComment, isHidden: true}), null);
    assert.equal(toPublicCommunityPost({...baseComment, content: "연락처는 010-1234-5678입니다."}), null);
    assert.equal(toPublicCommunityPost({...baseComment, content: "정확한 위치는 37.5665, 126.9780입니다."}), null);
    const projected = toPublicCommunityPost({...baseComment, nickname: "person@example.com"});
    assert.equal(projected?.authorLabel, "익명");
  });

  test("publishes only approved, non-expired report projections", () => {
    const approved = toPublicVerifiedSighting("report-1", {
      caseId: "case-1",
      visibility: "public",
      status: "approved",
      occurredAt: "2026-08-25T12:00:00.000Z",
      publishedAt: "2026-08-25T13:00:00.000Z",
      publicDescription: "운영 검토를 마친 공개 설명",
      publicLocationText: "서울특별시 중구 일대",
    });
    assert.equal(approved?.kind, "verified_sighting");
    const redactedLocation = toPublicVerifiedSighting("report-location", {
      caseId: "case-1",
      visibility: "public",
      status: "approved",
      occurredAt: "2026-08-25T12:00:00.000Z",
      publicDescription: "운영 검토를 마친 공개 설명",
      publicLocationText: "37.5665, 126.9780",
    });
    assert.equal(redactedLocation?.publicLocationText, "지역 비공개");
    assert.equal(toPublicVerifiedSighting("report-sensitive", {
      caseId: "case-1",
      visibility: "public",
      status: "approved",
      publicDescription: "연락처는 010-1234-5678입니다.",
    }), null);
    assert.equal(toPublicVerifiedSighting("report-2", {
      caseId: "case-1", visibility: "private", status: "pending", publicDescription: "비공개",
    }), null);
  });
});

describe("public text validation", () => {
  test("normalizes titles and rejects empty, overlong and private values", () => {
    assert.equal(normalizeCommunityTitle(" 가\n나 "), "가 나");
    assert.equal(normalizeCommunityTitle("가".repeat(80)), "가".repeat(80));
    for (const value of [undefined, 123, " ", "가".repeat(81), "전화 010-1234-5678", "https://example.com"]) {
      assert.equal(normalizeCommunityTitle(value), null);
    }
  });

  test("accepts a bounded public nickname", () => {
    assert.equal(normalizePublicNickname("  함께 찾는 사람  "), "함께 찾는 사람");
    assert.equal(normalizePublicNickname("010-1234-5678"), null);
  });

  test("detects direct identifiers and precise coordinates", () => {
    assert.equal(findUnsafePublicText("연락처 010-1234-5678"), "phone");
    assert.equal(findUnsafePublicText("메일 person@example.com"), "email");
    assert.equal(findUnsafePublicText("https://example.com 확인"), "url");
    assert.equal(findUnsafePublicText("tel:01012345678"), "url");
    assert.equal(findUnsafePublicText("37.5665, 126.9780"), "coordinates");
  });
});
