import { describe, expect, it } from "vitest";
import { buildQualifiedCsv } from "./export";
import { cleanCompanyName, preprocessRows, qualifyLead } from "./qualification";
import { recoverInterruptedCampaign, type Campaign } from "./types";

const icp = "B2B software companies with 51-500 employees. Target CTOs, VPs of Engineering, and Engineering Managers.";

function lead(overrides: Record<string, string> = {}) {
  const row = {
    "Full Name": "Dr. Mary Ann",
    Email: "mary@acme.com",
    "Job Title": "VP of Engineering",
    Company: "Acme Co., Ltd.",
    "Company Domain": "acme.io",
    Industry: "Software",
    "Employee Count": "51-200",
    "Company Description": "B2B software platform",
    ...overrides,
  };
  return preprocessRows([row]).leads[0];
}

describe("lead preprocessing", () => {
  it("counts blank, malformed, and duplicate emails without stopping on bad rows", () => {
    const result = preprocessRows([
      { Email: "valid@acme.com" },
      { Email: "" },
      { Email: "not-an-email" },
      { Email: "VALID@acme.com" },
    ]);
    expect(result.summary).toMatchObject({ imported: 4, blankEmails: 1, malformedEmails: 1, duplicateEmails: 1, remaining: 1 });
    expect(result.leads).toHaveLength(1);
  });
});

describe("campaign recovery", () => {
  it("restores an interrupted running campaign as paused at the saved progress", () => {
    const campaign = {
      id: "resume-check", name: "Resume check", createdAt: "", updatedAt: "", status: "running",
      fileName: "", icpFileName: "", icpText: "", companyPrompt: "", titlePrompt: "", progress: 250,
      leads: [], summary: { imported: 0, blankEmails: 0, malformedEmails: 0, duplicateEmails: 0, remaining: 0, companyFit: 0, companyNoFit: 0, titleFit: 0, titleNoFit: 0, personalEmails: 0, domainMismatches: 0, finalQualified: 0 },
    } as Campaign;
    expect(recoverInterruptedCampaign(campaign)).toMatchObject({ status: "paused", progress: 250 });
  });
});

describe("qualification rules", () => {
  it("accepts employee ranges, title synonyms, TLD variation, and cleans exported names", () => {
    const result = qualifyLead(lead(), icp);
    expect(result.status).toBe("qualified");
    expect(result.firstName).toBe("Mary");
    expect(result.fullName).toBe("Mary");
    expect(result.company).toBe("Acme");
  });

  it("drops public mailbox addresses when they differ from the company domain", () => {
    const result = qualifyLead(lead({ Email: "mary@gmail.com" }), icp);
    expect(result.status).toBe("personal_email");
  });

  it("allows a public mailbox when it is also the company domain", () => {
    const result = qualifyLead(lead({ Email: "mary@gmail.com", "Company Domain": "gmail.com" }), icp);
    expect(result.status).toBe("qualified");
  });

  it("drops a mismatched work domain", () => {
    const result = qualifyLead(lead({ Email: "mary@otherco.com" }), icp);
    expect(result.status).toBe("domain_mismatch");
  });

  it("removes company suffix punctuation and promotional headlines", () => {
    expect(cleanCompanyName("Acme Co., Ltd.")).toBe("Acme");
    expect(cleanCompanyName("Forceget Supply Chain Logistics - Powered by AI")).toBe("Forceget Supply Chain Logistics");
    expect(cleanCompanyName("TFWW, Inc (TForce Worldwide)")).toBe("TForce Worldwide");
  });

  it("exports cleaned fields and preserves additional CSV columns", () => {
    const qualified = qualifyLead(lead({ "Source Note": 'priority, "tier"' }), icp);
    const csv = buildQualifiedCsv([qualified]);
    expect(csv).toContain('"Mary","","mary@acme.com","VP of Engineering","Acme"');
    expect(csv).toContain('"Source Note"');
    expect(csv).toContain('"priority, ""tier"""');
  });
});
