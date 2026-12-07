export interface ReportPersonInfo {
  name?: string;
  age?: number;
  gender?: 'male' | 'female' | 'unknown';
  missingDate?: string;
  clothing?: string;
  characteristics?: string;
}

export interface PublicMapReportDto {
  publicPerson?: ReportPersonInfo | null;
  media?: Array<{ id: string; mediaType: 'image'; url: string }>;
  id: string;
  kind: 'report';
  caseId: string;
  reportType: string;
  occurredAt: string;
  publicDescription: string;
  publicLocationText: string;
  publicLocation: { lat: number; lng: number };
  publicRadiusM: number;
  publicStatus: 'approved' | 'forwarded' | 'confirmed';
  sourceLabel: string;
  href: string;
}
