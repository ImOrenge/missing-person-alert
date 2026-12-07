import {parseReportPersonInfo} from "./person-info";

// Only the approved public record is passed here; never read private media drafts.
export const projectPublicReportPerson = (reportId: string, data: Record<string, any>) => ({
  publicPerson: parseReportPersonInfo(data.publicPerson),
  media: (Array.isArray(data.media) ? data.media : []).flatMap((item: any) => {
    if (item?.mediaType !== "image" || typeof item.url !== "string" || typeof item.id !== "string") return [];
    try {
      const url = new URL(item.url);
      const path = decodeURIComponent(url.pathname);
      if (url.protocol !== "https:" || url.hostname !== "firebasestorage.googleapis.com" ||
        !path.includes(`/o/report-public/${reportId}/${item.id}/`) || !path.endsWith(".webp")) return [];
      return [{id: item.id, mediaType: "image" as const, url: item.url}];
    } catch { return []; }
  }).slice(0, 5),
});
