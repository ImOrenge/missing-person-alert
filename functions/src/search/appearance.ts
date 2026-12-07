/** Conservative Korean clothing hints. Never infer identity or return the original narrative. */
const colors = {
  black: ["검정", /검정색?|검은빛|검은색?|까만색?|까망|흑색|블랙/],
  white: ["흰색", /흰색?|하얀색?|하양색?|백색|화이트/],
  gray: ["회색", /회색|회백색?|회갈색|잿빛|그레이|쥐색|차콜|챠콜/],
  red: ["빨강", /빨강색?|빨간색?|빨갛|적색|붉은|레드/],
  orange: ["주황", /주황색?|오렌지색?|주홍색?/],
  yellow: ["노랑", /노란색?|노랑색?|황색|옐로|겨자색/],
  green: ["초록", /초록색?|녹색|연두색?|그린|카키색?/],
  blue: ["파랑", /파란색?|파랑색?|청색|하늘색|소라색|블루|푸른/],
  navy: ["남색", /남색|네이비색?|곤색|남청색?|감색/],
  purple: ["보라", /보라색?|자주색|퍼플/],
  pink: ["분홍", /분홍색?|핑크색?/],
  brown: ["갈색", /갈색|밤색|브라운|고동색/],
  beige: ["베이지", /베이지색?|아이보리색?|크림색/],
} as const;
const extras = {
  glasses: ["안경", /안경|선글라스|썬글라스/],
  hat: ["모자", /모자|야구캡|비니|캡모자|벙거지/],
  bag: ["가방", /가방|백팩|배낭|숄더백|크로스백|에코백|핸드백|책가방|힙색/],
  mask: ["마스크", /마스크/],
} as const;
export const colorKeys = Object.keys(colors);
export const accessoryKeys = Object.keys(extras);
type Color = keyof typeof colors;
type Accessory = keyof typeof extras;
const absent = /\s*(?:을|를|은|는|이|가)?\s*[:：-]?\s*(?:없|미\s*착|미\s*소지|안\s*(?:씀|착|쓰|낌)|벗|(?:쓰|끼|지니)지\s*않|착용\s*(?:안|하지|여부|없|불명|미상)|불명|미상|[xX])/;
const excluded = accessoryKeys.map(key => new RegExp("(?:" + extras[key as Accessory][1].source + ")" + absent.source, "g"));
function withoutNegatedAccessories(value: string) {
  return excluded.reduce((result, pattern) => result.replace(pattern, " "), value);
}

// Search the same colour/accessory vocabulary that the filter buttons use.
// Replace in a single pass so a canonical colour is never interpreted twice.
const synonyms: Array<readonly [string, RegExp]> = [
  ...Object.values(colors), ...Object.values(extras),
  ["재킷", /자켓|재킷/], ["점퍼", /잠바|점퍼/],
  ["티셔츠", /티샤쓰|티셔쓰|티셔츠/], ["치마", /치마|스커트/],
  ["바지", /바지|팬츠/], ["가디건", /카디건|가디건/],
];
const variants = new RegExp(synonyms.map(([, pattern]) => pattern.source).join("|"), "g");
export const appearanceText = (text: string) => withoutNegatedAccessories(text.normalize("NFC"))
  .replace(variants, word => synonyms.find(([, pattern]) => pattern.test(word))?.[0] ?? word);

const top =
  /티셔츠|티샤쓰|티셔쓰|반팔|긴팔|반소매|긴소매|셔츠|남방|맨투맨|후드|점퍼|잠바|패딩|조끼|재킷|자켓|코트|니트|스웨터|가디건|카디건|블라우스|외투|웃옷|티/;
const bottom = /청바지|반바지|긴바지|바지|치마|스커트|레깅스|슬랙스|팬츠|하의/;
const other = /신발|운동화|구두|슬리퍼|양말|머리|목도리|모자|안경|가방|마스크|백팩|배낭|신장/;
const colorExpr = colorKeys.map((key) => colors[key as Color][1].source).join("|");
const token = new RegExp(
  "상의|상체|하의|하체|" + other.source + "|" + bottom.source + "|" + top.source + "|" + colorExpr,
  "g",
);

// Prefer explicit labels ("상의 검정 하의 흰색"). Otherwise Korean descriptions
// generally place colour before the noun ("검정 티 흰 바지").
export function appearance(value: string) {
  const upper = new Set<Color>(),
    lower = new Set<Color>();
  value = withoutNegatedAccessories(value.normalize("NFC"));
  const accessories = accessoryKeys.filter(key => extras[key as Accessory][1].test(value)) as Accessory[];
  for (const part of value.split(/[,;/.\n]/)) {
    const tokens = part.match(token) || [];
    let label: Set<Color> | undefined;
    let pending: Color[] = [];
    let previous: Set<Color> | undefined;
    for (const word of tokens) {
      if (/^(상의|상체|하의|하체)$/.test(word)) {
        const target = word.startsWith("상") ? upper : lower;
        label = pending.length ? undefined : target;
        pending.forEach((color) => target.add(color));
        pending = [];
        previous = undefined;
      } else if (other.test(word)) {
        pending = [];
        label = undefined;
        previous = undefined;
      } else if (top.test(word) || bottom.test(word)) {
        const target = bottom.test(word) ? lower : upper;
        pending.forEach((color) => target.add(color));
        if (word === "청바지" && !pending.length && !lower.size) lower.add("blue");
        pending = [];
        label = undefined;
        previous = target;
      } else {
        const color = colorKeys.find((key) => colors[key as Color][1].test(word)) as Color | undefined;
        if (color) {
          if (label) label.add(color);
          else pending.push(color);
        }
      }
    }
    pending.forEach((color) => previous?.add(color));
  }
  return {
    upper,
    lower,
    accessories,
    features: [
      ...Array.from(upper, (color) => "상의 " + colors[color][0]),
      ...Array.from(lower, (color) => "하의 " + colors[color][0]),
      ...accessories.map((key) => extras[key][0]),
    ],
  };
}
