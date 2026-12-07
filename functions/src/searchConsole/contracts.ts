export type RangeDays = 7 | 28 | 90;
// CTR is a fraction, not a percentage. Position is null for no impressions.
export interface Metrics { clicks: number; impressions: number; ctr: number; position: number | null }
export interface Period { start: string; end: string; totals: Metrics }
export interface Comparison { current: Metrics; previous: Metrics }
export interface PageRow extends Comparison { path: string }
export interface Report {
  current: Period;
  previous: Period;
  daily: Array<Metrics & {date: string}>;
  pages: PageRow[];
  opportunities: PageRow[];
  queries: Array<Metrics & {query: string}>;
  overlaps: Array<{query: string; pages: Array<Metrics & {path: string}>}>;
  regions: Array<Comparison & {slug: string}>;
  truncated: boolean;
}
export type Query = (body: Record<string, unknown>) => Promise<{rows?: Array<{
  keys?: string[]; clicks: number; impressions: number; ctr: number; position: number;
}>}>;
export interface Inspection {
  verdict: string; coverageState: string; indexingState: string; pageFetchState: string;
  robotsTxtState: string; lastCrawlTime: string | null;
}
export interface GoogleClient {query: Query; inspect: (absoluteUrl: string) => Promise<Inspection>}
export interface Dashboard {
  configured: boolean;
  site: string | null;
  syncing: boolean;
  lastSuccess: string | null;
  lastAttempt: string | null;
  error: string | null;
  report: Report | null;
  // KST site counters for the same calendar labels as the PT report.
  regionalActions: Array<{slug: string; entries: number; subscriptions: number}> | null;
}
export interface InspectionResult extends Inspection {
  checkedAt: string;
  caseStatus: "active" | "withdrawn" | "missing" | null;
}
