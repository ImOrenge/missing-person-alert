import {strict as assert} from "node:assert";
import {test} from "node:test";
import {validateCreateReportInput} from "./report-validation";
import {projectPublicReportPerson} from "./public-person";
import {parseReportPersonInfo} from "./person-info";

const person = {name: "제보인물", age: 0, gender: "female", clothing: "노란 모자", missingDate: "2026-01-01"};
const input = {
  clientRequestId: "person-info-contract-0001", reportType: "new_case_lead",
  occurredAt: new Date(Date.now() - 60000).toISOString(),
  location: {address: "서울특별시 중구", lat: 37.5, lng: 127},
  description: "노란 모자를 쓴 사람을 버스 정류장 근처에서 목격했습니다.",
  consent: {processing: true, accuracy: true, sensitiveLocation: true},
};

test("optional person information preserves legacy submissions and validates supplied values", () => {
  assert.equal(validateCreateReportInput(input).ok, true);
  const result = validateCreateReportInput({...input, person});
  assert.equal(result.ok, true);
  if (result.ok) assert.deepEqual(result.input.person, person);
  for (const invalid of [null, [], {...person, age: -1}, {...person, age: 1.5}, {...person, age: "20"}, {...person, gender: "other"}, {...person, phone: "01012345678"}, {...person, missingDate: "2026-02-30"}, {...person, missingDate: "2999-01-01"}]) {
    assert.equal(validateCreateReportInput({...input, person: invalid}).ok, false);
  }
});

test("public projection only uses approved person information and approved report media", () => {
  const url = "https://firebasestorage.googleapis.com/v0/b/demo/o/report-public%2Freport-1%2Fphoto-1%2F2.webp?alt=media";
  const projected = projectPublicReportPerson("report-1", {
    publicPerson: person, person: {name: "private"}, rawText: "private", contact: {phone: "private"},
    media: [
      {id: "photo-1", mediaType: "image", url},
      {id: "photo-1", mediaType: "image", url: url.replace("report-public", "report-private")},
      {id: "photo-1", mediaType: "image", url: url.replace("report-1", "another-report")},
      {id: "photo-1", mediaType: "image", url: "javascript:alert(1)"},
    ],
  });
  assert.deepEqual(projected, {publicPerson: person, media: [{id: "photo-1", mediaType: "image", url}]});
  assert.deepEqual(projectPublicReportPerson("old", {person}), {publicPerson: null, media: []});
  assert.equal(parseReportPersonInfo({...person, contact: "private"}), null);
});
