import { regions } from '../display/regions';

// Suggested nearby provinces, including across water. No device location is used.
const nearby: Record<string, string[]> = {
  seoul: ['gyeonggi', 'incheon'],
  busan: ['gyeongnam', 'ulsan'],
  daegu: ['gyeongbuk', 'gyeongnam'],
  incheon: ['gyeonggi', 'seoul'],
  gwangju: ['jeonnam', 'jeonbuk'],
  daejeon: ['sejong', 'chungnam', 'chungbuk'],
  ulsan: ['busan', 'gyeongnam', 'gyeongbuk'],
  sejong: ['daejeon', 'chungnam', 'chungbuk'],
  gyeonggi: ['seoul', 'incheon', 'gangwon', 'chungbuk', 'chungnam'],
  gangwon: ['gyeonggi', 'chungbuk', 'gyeongbuk'],
  chungbuk: ['sejong', 'daejeon', 'chungnam', 'gyeonggi', 'gangwon', 'gyeongbuk', 'jeonbuk'],
  chungnam: ['daejeon', 'sejong', 'chungbuk', 'gyeonggi', 'jeonbuk'],
  jeonbuk: ['jeonnam', 'chungnam', 'chungbuk', 'gyeongbuk', 'gyeongnam', 'gwangju'],
  jeonnam: ['gwangju', 'jeonbuk', 'gyeongnam'],
  gyeongbuk: ['daegu', 'ulsan', 'gyeongnam', 'gangwon', 'chungbuk', 'jeonbuk'],
  gyeongnam: ['busan', 'ulsan', 'daegu', 'gyeongbuk', 'jeonbuk', 'jeonnam'],
  jeju: ['jeonnam'],
};

export function nearbyRegions(slug: string) {
  return (regions.some((r) => r.slug === slug) ? nearby[slug] || [] : []).flatMap((neighbor) =>
    regions.filter((r) => r.slug === neighbor),
  );
}
