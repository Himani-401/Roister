export type LeadStatus =
  | "pending"
  | "blank_email"
  | "malformed_email"
  | "duplicate_email"
  | "company_no_fit"
  | "title_no_fit"
  | "personal_email"
  | "domain_mismatch"
  | "qualified";

export type Lead = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  fullName: string;
  title: string;
  company: string;
  companyDomain: string;
  industry: string;
  employees: string;
  description: string;
  location: string;
  status: LeadStatus;
  companyFit: boolean | null;
  titleFit: boolean | null;
  raw: Record<string, string>;
};

export type CampaignSummary = {
  imported: number;
  blankEmails: number;
  malformedEmails: number;
  duplicateEmails: number;
  remaining: number;
  companyFit: number;
  companyNoFit: number;
  titleFit: number;
  titleNoFit: number;
  personalEmails: number;
  domainMismatches: number;
  finalQualified: number;
};

export type Campaign = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  status: "ready" | "running" | "paused" | "complete";
  fileName: string;
  icpFileName: string;
  icpText: string;
  companyPrompt: string;
  titlePrompt: string;
  progress: number;
  leads: Lead[];
  importErrors?: string[];
  summary: CampaignSummary;
};

export const emptySummary = (): CampaignSummary => ({
  imported: 0,
  blankEmails: 0,
  malformedEmails: 0,
  duplicateEmails: 0,
  remaining: 0,
  companyFit: 0,
  companyNoFit: 0,
  titleFit: 0,
  titleNoFit: 0,
  personalEmails: 0,
  domainMismatches: 0,
  finalQualified: 0,
});

export function recoverInterruptedCampaign(campaign: Campaign): Campaign {
  return campaign.status === "running" ? { ...campaign, status: "paused" } : campaign;
}
