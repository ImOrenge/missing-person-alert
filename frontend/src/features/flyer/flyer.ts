export type Flyer = {
  id: string;
  name: string;
  region: string;
  missingDate: string;
  age: string | null;
  detailUrl: string;
  photoUrl: string | null;
  photoDisabled?: boolean;
};
export type Publication = { item: Flyer; day: string; until: number };
export const unavailable =
  '현재 전단지로 게시할 수 없는 사건입니다. 기존 전단지는 회수하고 온라인 게시물을 삭제해 주세요.';
export const retry = '최신 공개 정보를 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.';
export const pathFor = (id: string) => '/api/v2/display/case/' + encodeURIComponent(id);
const kstDay = (time: number) => new Date(time + 9 * 3600000).toISOString().slice(0, 10);
export const reviewDay = (day: string) => new Date(Date.parse(day) + 7 * 86400000).toISOString().slice(0, 10);
export function publication(id: string, body: any, started: number, now = Date.now()): Publication {
  const base = pathFor(id),
    suffix = '?channel=flyer',
    item = body?.item;
  const checked = Date.parse(body?.checkedAt),
    expires = Date.parse(body?.expiresAt);
  const until = Math.min(expires, started + Math.min(120000, expires - checked));
  if (
    !(until > now) ||
    !item ||
    item.id !== id ||
    item.detailUrl !== base + suffix ||
    !(item.photoUrl === null || item.photoUrl === base + '/photo' + suffix) ||
    ![item.name, item.region, item.missingDate].every((v) => typeof v === 'string' && v.length > 0) ||
    !(item.age === null || typeof item.age === 'string')
  )
    throw Error(retry);
  return { item, until, day: kstDay(checked) };
}

export async function check(id: string, signal: AbortSignal) {
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw Error(unavailable);
  const started = Date.now();
  const res = await fetch(pathFor(id) + '/data?channel=flyer', { cache: 'no-store', credentials: 'omit', signal });
  if (res.status === 410) throw Error(unavailable);
  if (!res.ok) throw Error(retry);
  return publication(id, await res.json(), started);
}

export async function loadPhoto(path: string | null, signal: AbortSignal): Promise<HTMLImageElement | null> {
  if (!path) return null;
  const response = await fetch(path, { cache: 'no-store', credentials: 'omit', signal });
  if (!response.ok) throw Error(retry);
  const url = URL.createObjectURL(await response.blob());
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// A single layout is used for the live preview, one-sheet print and 4:5 social image.
// Keep all text inside a 12 mm print margin and preserve the original photo aspect ratio.
export function draw(
  data: Publication,
  photo: HTMLImageElement | null,
  qr: HTMLCanvasElement,
  format: 'print' | 'png',
) {
  const canvas = document.createElement('canvas');
  const print = format === 'print';
  canvas.width = print ? 1654 : 1080;
  canvas.height = print ? 2339 : 1350;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error(retry);
  const scale = canvas.width / 1080;
  ctx.scale(scale, scale);
  const h = canvas.height / scale,
    extra = h - 1350;
  const ink = '#102943',
    accent = '#00685e',
    muted = '#455a70';
  const rect = (x: number, y: number, w: number, height: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, height);
  };
  const text = (
    value: string,
    x: number,
    y: number,
    size: number,
    width: number,
    color = ink,
    bold = true,
    align: CanvasTextAlign = 'left',
  ) => {
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.font =
      (bold ? '700 ' : '400 ') + size + 'px "Malgun Gothic","Apple SD Gothic Neo","Noto Sans KR",sans-serif';
    ctx.fillText(value, x, y, width);
  };
  rect(0, 0, 1080, h, 'white');
  text('MissingAlert', 68, 88, 34, 320, accent);
  text('공개 수색  /  ' + data.day + ' 제작', 1012, 88, 25, 580, muted, false, 'right');
  rect(68, 127, 944, 4, ink);
  text('이분을 찾고 있습니다', 540, 220, 80, 944, ink, true, 'center');
  const top = 306,
    height = 528 + extra,
    right = photo ? 604 : 100;
  if (photo) {
    rect(68, top, 485, height, '#f0f3f6');
    const ratio = Math.min(485 / photo.naturalWidth, height / photo.naturalHeight);
    const w = photo.naturalWidth * ratio,
      ph = photo.naturalHeight * ratio;
    ctx.drawImage(photo, 68 + (485 - w) / 2, top + (height - ph) / 2, w, ph);
  } else {
    rect(68, top, 944, height, '#f1f6f7');
  }
  const width = 1012 - right - (photo ? 0 : 32);
  const fields = [
    ['이름', data.item.name],
    ['실종 당시 나이', data.item.age ? data.item.age + '세' : '공개 정보 없음'],
    ['실종일', data.item.missingDate],
    ['실종 지역', data.item.region],
  ];
  fields.forEach(([key, value], i) => {
    const y = top + (height / 4) * i + 25;
    text(key, right, y, 26, width, accent);
    text(value, right, y + 58, i === 0 ? 61 : 44, width);
  });
  const line = top + height + 46;
  rect(68, line, 944, 3, ink);
  text('관련 정보를 알고 계신가요?', 68, line + 78, 44, 615);
  text('긴급 신고 112', 68, line + 154, 56, 610, accent);
  text('QR로 최신 공개 상태를 확인하고', 68, line + 229, 33, 608, ink, false);
  text('목격 정보를 제보해 주세요.', 68, line + 277, 33, 608, ink, false);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(qr, 706, line + 24, 306, 306);
  rect(68, h - 139, 944, 2, '#a9b7c3');
  text(
    '출처  경찰청 안전Dream 공개정보     ·     ' + reviewDay(data.day) + '까지 게시 후 다시 확인',
    68,
    h - 104,
    24,
    944,
    muted,
    false,
  );
  text('공개가 종료되면 전단지를 회수하고 공유한 이미지도 삭제해 주세요.', 68, h - 62, 27, 944);
  return canvas;
}
