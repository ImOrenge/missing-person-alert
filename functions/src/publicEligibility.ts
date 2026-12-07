export function officialPhoto(id: string, data: Record<string, any>) {
  const expected = "https://www.safe182.go.kr/api/lcm/imgView.do?msspsnIdntfccd=" + id;
  return data.photo === expected && data.visibility?.photo !== false ? expected : null;
}

export const publicCase = (data?: Record<string, any>): boolean =>
  !!data && data.source === "api" && data.status === "active" && data.seoVisible === true &&
  data.visibility?.public !== false && data.visibility?.searchable !== false;

export const photoPath = (id: string, data: Record<string, any>) =>
  /^[A-Za-z0-9_-]{1,200}$/.test(id) && officialPhoto(id, data) ? "/api/public/case-photo/" + id : null;
