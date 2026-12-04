import type { Lead } from "./types";

const standardFields = [
  "first_name",
  "last_name",
  "email",
  "job_title",
  "company",
  "company_domain",
  "industry",
  "employee_count",
  "location",
];

const canonical = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
const escapeCsv = (value: string) => `"${value.replaceAll('"', '""')}"`;

export function buildQualifiedCsv(leads: Lead[]) {
  const standardKeys = new Set(standardFields.map(canonical));
  const sourceFields = [...new Set(leads.flatMap((lead) => Object.keys(lead.raw)))].filter((field) => !standardKeys.has(canonical(field)));
  const headers = [...standardFields, ...sourceFields];
  const rows = leads.map((lead) => {
    const values: Record<string, string> = {
      first_name: lead.firstName,
      last_name: lead.lastName,
      email: lead.email,
      job_title: lead.title,
      company: lead.company,
      company_domain: lead.companyDomain,
      industry: lead.industry,
      employee_count: lead.employees,
      location: lead.location,
    };
    for (const [field, value] of Object.entries(lead.raw)) values[field] = value;
    Object.assign(values, {
      first_name: lead.firstName,
      last_name: lead.lastName,
      email: lead.email,
      job_title: lead.title,
      company: lead.company,
      company_domain: lead.companyDomain,
      industry: lead.industry,
      employee_count: lead.employees,
      location: lead.location,
    });
    return headers.map((header) => escapeCsv(values[header] ?? "")).join(",");
  });
  return [headers.map(escapeCsv).join(","), ...rows].join("\r\n");
}
