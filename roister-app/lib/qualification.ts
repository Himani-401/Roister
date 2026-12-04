import { emptySummary, type CampaignSummary, type Lead, type LeadStatus } from "./types";

const normalizeHeader = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

function findValue(row: Record<string, string>, names: string[]) {
  const normalized = new Map(Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]));
  for (const name of names) {
    const value = normalized.get(normalizeHeader(name));
    if (value?.trim()) return value.trim();
  }
  return "";
}

function domainFrom(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .split(/[/:?#]/)[0];
}

export function leadFromRow(row: Record<string, string>, index: number): Lead {
  const firstName = findValue(row, ["first name", "firstname", "first_name", "given name"]);
  const lastName = findValue(row, ["last name", "lastname", "last_name", "surname"]);
  const fullName = findValue(row, ["full name", "name", "contact name", "person name"]) || [firstName, lastName].filter(Boolean).join(" ");
  const rawDomain = findValue(row, ["company domain", "domain", "website", "company website", "company url"]);
  return {
    id: `${index}-${Math.random().toString(36).slice(2, 8)}`,
    email: findValue(row, ["email", "email address", "work email", "business email"]),
    firstName,
    lastName,
    fullName,
    title: findValue(row, ["job title", "title", "position", "role"]),
    company: findValue(row, ["company name", "company", "organization", "organisation"]),
    companyDomain: domainFrom(rawDomain),
    industry: findValue(row, ["industry", "company industry", "sector"]),
    employees: findValue(row, ["employee count", "employees", "company size", "number of employees", "employee range"]),
    description: findValue(row, ["company description", "description", "company overview", "about company"]),
    location: findValue(row, ["location", "company location", "country", "city"]),
    status: "pending",
    companyFit: null,
    titleFit: null,
    raw: row,
  };
}

export function createPrompts(icp: string) {
  const brief = icp.trim() || "the uploaded ideal customer profile";
  return {
    company: `Evaluate company fit against this ideal customer profile: ${brief}\n\nUse the company's industry, description, employee count, and location. Return fit only when the available evidence matches the target; otherwise return no_fit.`,
    title: `Evaluate the contact's job title against the decision-makers in this ideal customer profile: ${brief}\n\nReturn fit only when the title indicates a relevant buyer or influencer; otherwise return no_fit.`,
  };
}

const industries: Record<string, string[]> = {
  software: ["software", "saas", "technology", "tech", "cloud", "developer", "cybersecurity", "artificial intelligence", "ai ", "machine learning"],
  finance: ["finance", "financial services", "fintech", "banking", "insurance", "payments"],
  healthcare: ["healthcare", "health care", "medical", "biotech", "pharma", "hospital"],
  manufacturing: ["manufacturing", "industrial", "factory", "automotive", "aerospace"],
  logistics: ["logistics", "supply chain", "freight", "transportation", "shipping"],
  retail: ["retail", "ecommerce", "e-commerce", "consumer goods", "marketplace"],
  construction: ["construction", "building", "real estate", "property development"],
  education: ["education", "edtech", "school", "university", "learning"],
  energy: ["energy", "utilities", "renewable", "oil and gas"],
  consulting: ["consulting", "professional services", "agency", "staffing"],
};

const roleGroups: Record<string, string[]> = {
  cto: ["cto", "chief technology officer", "chief technical officer", "vp engineering", "vp of engineering", "vice president of engineering", "engineering director"],
  engineering: ["engineering manager", "head of engineering", "software engineer", "technical lead", "devops", "platform engineer", "infrastructure"],
  executive: ["ceo", "chief executive officer", "founder", "co-founder", "owner", "president"],
  finance: ["cfo", "chief financial officer", "finance director", "controller"],
  sales: ["sales director", "vp sales", "vice president of sales", "head of sales", "revenue operations", "sales operations"],
  marketing: ["cmo", "chief marketing officer", "marketing director", "vp marketing", "head of marketing"],
  operations: ["coo", "chief operating officer", "operations director", "head of operations", "supply chain director"],
  people: ["chro", "chief human resources officer", "hr director", "people operations", "head of talent"],
};

function targetIndustryGroups(icp: string) {
  const normalized = icp.toLowerCase();
  return Object.values(industries).filter((terms) => terms.some((term) => normalized.includes(term)));
}

function targetRoleTerms(icp: string) {
  const normalizeRole = (value: string) => value.toLowerCase().replace(/\bof\b/g, " ").replace(/\bvps\b/g, "vp").replace(/\s+/g, " ").trim();
  const normalized = normalizeRole(icp);
  return Object.values(roleGroups).flat().filter((term) => normalized.includes(normalizeRole(term)));
}

function fitsCompany(lead: Lead, icp: string) {
  const targetGroups = targetIndustryGroups(icp);
  const companyEvidence = `${lead.industry} ${lead.description} ${lead.company}`.toLowerCase();
  if (targetGroups.length && companyEvidence.trim()) {
    const industryMatch = targetGroups.some((group) => group.some((term) => companyEvidence.includes(term)));
    if (!industryMatch) return false;
  }

  const employeeRange = icp.match(/(\d{1,6})\s*(?:-|–|to)\s*(\d{1,6})\s*(?:employees|people|staff)/i);
  const employeeValues = lead.employees.match(/\d+/g)?.map(Number) ?? [];
  if (employeeRange && employeeValues.length) {
    const min = Number(employeeRange[1]);
    const max = Number(employeeRange[2]);
    const companyMin = employeeValues[0];
    const companyMax = employeeValues[1] ?? companyMin;
    if (companyMax < min || companyMin > max) return false;
  }

  return Boolean(lead.company || lead.companyDomain);
}

function fitsTitle(lead: Lead, icp: string) {
  if (!lead.title.trim()) return false;
  const targets = targetRoleTerms(icp);
  if (!targets.length) return true;
  const normalizeRole = (value: string) => value.toLowerCase().replace(/\bof\b/g, " ").replace(/\bvps\b/g, "vp").replace(/\s+/g, " ").trim();
  const title = normalizeRole(lead.title);
  return targets.some((term) => title.includes(normalizeRole(term)) || (term === "cto" && title.includes("technology officer")));
}

const personalDomains = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "hotmail.com", "outlook.com",
  "live.com", "msn.com", "icloud.com", "me.com", "aol.com", "protonmail.com", "proton.me",
]);

function domainMatches(emailDomain: string, companyDomain: string) {
  if (!companyDomain) return false;
  const email = domainFrom(emailDomain);
  const company = domainFrom(companyDomain);
  if (email === company) return true;
  const emailBrand = email.split(".")[0];
  const companyBrand = company.split(".")[0];
  return emailBrand.length > 1 && emailBrand === companyBrand;
}

function cleanPersonName(value: string) {
  const prefixPattern = /^(?:dr|prof|professor|mr|mrs|ms|miss|sir)\.?\s+/i;
  const hadPrefix = prefixPattern.test(value.trim());
  const withoutPrefix = value.trim().replace(prefixPattern, "");
  const withoutSymbols = withoutPrefix.replace(/[^\p{L}\p{N}\s'.-]/gu, "").replace(/\s+/g, " ").trim();
  const removedSymbols = withoutSymbols !== withoutPrefix;
  return (hadPrefix || removedSymbols) ? (withoutSymbols.split(" ")[0] ?? "") : withoutSymbols;
}

export function cleanCompanyName(value: string) {
  let cleaned = value.trim();
  const parenthetical = cleaned.match(/\(([^()]*)\)/);
  if (parenthetical) cleaned = parenthetical[1].trim();
  cleaned = cleaned.split(/\s+[-–—]\s+/)[0].trim();
  cleaned = cleaned.replace(/,?\s+(?:Pte\s+Ltd|Private Limited|Co\.?\s*,?\s*Ltd\.?|Limited|Ltd\.?|Incorporated|Inc\.?|LLC|LLP|PLC|GmbH|Corp\.?|Corporation|Company|Co\.?)\s*$/i, "");
  return cleaned.replace(/[,.\s]+$/, "").trim();
}

export function preprocessRows(rows: Record<string, string>[]) {
  const summary = emptySummary();
  summary.imported = rows.length;
  const seen = new Set<string>();
  const leads: Lead[] = [];

  rows.forEach((row, index) => {
    const lead = leadFromRow(row, index);
    const email = lead.email.trim().toLowerCase();
    if (!email) {
      lead.status = "blank_email";
      summary.blankEmails += 1;
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      lead.status = "malformed_email";
      summary.malformedEmails += 1;
    } else if (seen.has(email)) {
      lead.status = "duplicate_email";
      summary.duplicateEmails += 1;
    } else {
      seen.add(email);
      lead.email = email;
      leads.push(lead);
    }
  });

  summary.remaining = leads.length;
  return { leads, summary };
}

export function qualifyLead(lead: Lead, icp: string, fitDecision?: { companyFit: boolean; titleFit: boolean }): Lead {
  const companyFit = fitDecision?.companyFit ?? fitsCompany(lead, icp);
  if (!companyFit) return { ...lead, companyFit: false, status: "company_no_fit" };
  const titleFit = fitDecision?.titleFit ?? fitsTitle(lead, icp);
  if (!titleFit) return { ...lead, companyFit: true, titleFit: false, status: "title_no_fit" };

  const emailDomain = lead.email.split("@")[1]?.toLowerCase() ?? "";
  const companyDomain = lead.companyDomain || "";
  if (personalDomains.has(emailDomain) && emailDomain !== companyDomain) {
    return { ...lead, companyFit: true, titleFit: true, status: "personal_email" };
  }
  if (!domainMatches(emailDomain, companyDomain)) {
    return { ...lead, companyFit: true, titleFit: true, status: "domain_mismatch" };
  }

  const cleanName = cleanPersonName(lead.fullName);
  const nameParts = cleanName.split(/\s+/);
  const cleanedCompany = cleanCompanyName(lead.company);
  return {
    ...lead,
    firstName: lead.firstName ? cleanPersonName(lead.firstName) : (nameParts[0] ?? ""),
    lastName: lead.lastName ? cleanPersonName(lead.lastName) : nameParts.slice(1).join(" "),
    fullName: cleanName,
    company: cleanedCompany,
    companyFit: true,
    titleFit: true,
    status: "qualified",
  };
}

export function summarizeLeads(imported: number, dropped: { blankEmails: number; malformedEmails: number; duplicateEmails: number }, leads: Lead[]): CampaignSummary {
  const summary = { ...emptySummary(), imported, ...dropped, remaining: leads.length };
  const statuses: LeadStatus[] = leads.map((lead) => lead.status);
  summary.companyFit = leads.filter((lead) => lead.companyFit === true).length;
  summary.companyNoFit = leads.filter((lead) => lead.companyFit === false).length;
  summary.titleFit = leads.filter((lead) => lead.titleFit === true).length;
  summary.titleNoFit = leads.filter((lead) => lead.titleFit === false).length;
  summary.personalEmails = statuses.filter((status) => status === "personal_email").length;
  summary.domainMismatches = statuses.filter((status) => status === "domain_mismatch").length;
  summary.finalQualified = statuses.filter((status) => status === "qualified").length;
  return summary;
}

export function initialLeadStatus(status: LeadStatus) {
  return status === "pending";
}
