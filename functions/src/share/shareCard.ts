import sharp from "sharp";
import qrCode from "qrcode-generator";
import {PUBLIC_SITE_ORIGIN} from "./sharePage";
import {glyphs} from "./shareGlyphs";

// These lines are also the plain text sent to the share sheet and clipboard.
const lines = [
  "공개 수색에 관심을 부탁드립니다.",
  "아래 링크에서 최신 공개 상태를 확인해 주세요.",
  "공개가 종료되면 저장한 사진과",
  "공유한 게시물을 삭제해 주세요.",
];
export const shareMessage = lines.join(" ");
const heading = "공개 수색 정보";
const brand = "MissingAlert";
const width = 1080;
const photoTop = 100;
const photoHeight = 880;

// Outlines make the Hangul independent of fonts installed on the Functions host.
function label(value: string, x: number, y: number, size: number, max: number, color: string) {
  let advance = 0;
  const paths = Array.from(value, char => {
    const [step, path] = glyphs[char];
    const part = path ? `<path transform="translate(${advance} 0)" d="${path}"/>` : "";
    advance += step;
    return part;
  });
  const scale = Math.min(size / 1000, max / advance);
  return `<g fill="${color}" transform="translate(${x} ${y}) scale(${scale} ${-scale})">${paths.join("")}</g>`;
}

function qr(url: string) {
  const code = qrCode(0, "M");
  code.addData(url, "Byte");
  code.make();
  const count = code.getModuleCount();
  const unit = Math.floor(288 / (count + 8));
  const start = Math.floor((288 - count * unit) / 2);
  let path = "";
  for (let y = 0; y < count; y++) {
    for (let x = 0; x < count; x++) {
      if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
    }
  }
  return `<path fill="#101820" transform="translate(${760 + start} ${photoTop + photoHeight + 12 + start}) scale(${unit})" d="${path}"/>`;
}

export async function renderShareCard(source: ReturnType<typeof sharp>, id: string): Promise<Buffer> {
  const url = PUBLIC_SITE_ORIGIN + "/share/" + encodeURIComponent(id);
  const urls = url.match(/.{1,50}/g)!;
  const bottom = photoTop + photoHeight;
  const height = bottom + 370 + (urls.length - 1) * 42;
  const navy = "#102f50";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="white"/>
    <rect width="100%" height="${photoTop}" fill="${navy}"/>
    ${label(heading, 44, 69, 52, 650, "white")}
    ${label(brand, 784, 65, 39, 250, "#bce8ff")}
    ${lines.map((line, i) => label(line, 44, bottom + 82 + i * 59, 40, 700, navy)).join("")}
    ${qr(url)}
    ${urls.map((line, i) => label(line, 44, bottom + 324 + i * 42, 36, 992, "#125b86")).join("")}
  </svg>`;
  const photo = await source.rotate().resize(width, photoHeight, {
    fit: "contain", background: "#eef2f6",
  }).flatten({background: "#eef2f6"}).png().toBuffer();
  return sharp(Buffer.from(svg)).composite([{input: photo, left: 0, top: photoTop}])
    .jpeg({quality: 91, chromaSubsampling: "4:4:4"}).toBuffer();
}
