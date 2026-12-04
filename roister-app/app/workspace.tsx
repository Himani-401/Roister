"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Papa from "papaparse";
import {
  Activity, ArrowDownToLine, ArrowRight, Check, CheckCircle2, ChevronDown, CircleHelp,
  FileSpreadsheet, FileText, Filter, Gauge, LayoutDashboard, LoaderCircle, Pause, Play,
  Plus, Search, Settings2, ShieldCheck, Sparkles, Upload, X,
} from "lucide-react";
import { createPrompts, preprocessRows, qualifyLead, summarizeLeads } from "@/lib/qualification";
import { buildQualifiedCsv } from "@/lib/export";
import { deleteCampaign, deleteRemoteCampaign, getCampaigns, saveCampaign, syncCampaign } from "@/lib/storage";
import { emptySummary, recoverInterruptedCampaign, type Campaign, type Lead } from "@/lib/types";

type Section = "campaigns" | "qualified" | "prompts";
const demoIcp = "B2B SaaS and software companies with 51-500 employees. Target CTOs, VPs of Engineering, Engineering Managers, and DevOps Leads.";

function demoCampaign(): Campaign {
  const rows: Record<string, string>[] = [
    { "First Name": "Morgan", "Last Name": "Lee", Email: "morgan@northstar.io", "Job Title": "Chief Technology Officer", Company: "Northstar Cloud, Inc.", "Company Domain": "northstar.io", Industry: "SaaS", "Employee Count": "160", "Company Description": "Cloud software platform for distributed teams" },
    { "First Name": "Avery", "Last Name": "Patel", Email: "avery@northstar.co", "Job Title": "VP of Engineering", Company: "Northstar Cloud, Inc.", "Company Domain": "northstar.io", Industry: "Software", "Employee Count": "160", "Company Description": "Cloud software platform for distributed teams" },
    { "First Name": "Jamie", "Last Name": "Chen", Email: "jamie@northstar.io", "Job Title": "DevOps Lead", Company: "Northstar Cloud, Inc.", "Company Domain": "northstar.io", Industry: "SaaS", "Employee Count": "160", "Company Description": "Cloud software platform for distributed teams" },
    { "First Name": "Sam", "Last Name": "Rivera", Email: "sam@atlasbuild.com", "Job Title": "CTO", Company: "Atlas Build LLC", "Company Domain": "atlasbuild.com", Industry: "Construction", "Employee Count": "120", "Company Description": "Commercial construction and development" },
    { "First Name": "Taylor", "Last Name": "Morgan", Email: "taylor@northstar.io", "Job Title": "Marketing Manager", Company: "Northstar Cloud, Inc.", "Company Domain": "northstar.io", Industry: "SaaS", "Employee Count": "160", "Company Description": "Cloud software platform for distributed teams" },
    { "First Name": "Riley", "Last Name": "Shah", Email: "riley@gmail.com", "Job Title": "Engineering Manager", Company: "Northstar Cloud, Inc.", "Company Domain": "northstar.io", Industry: "SaaS", "Employee Count": "160", "Company Description": "Cloud software platform for distributed teams" },
    { "First Name": "Jordan", "Last Name": "Kim", Email: "jordan@northstar.io", "Job Title": "Engineering Manager", Company: "Northstar Cloud, Inc.", "Company Domain": "northstar.io", Industry: "SaaS", "Employee Count": "160", "Company Description": "Cloud software platform for distributed teams" },
    { "First Name": "", "Last Name": "", Email: "", "Job Title": "CTO", Company: "Northstar Cloud", "Company Domain": "northstar.io", Industry: "SaaS" },
    { "First Name": "Quinn", "Last Name": "Ford", Email: "quinn@northstar.io", "Job Title": "CTO", Company: "Northstar Cloud", "Company Domain": "northstar.io", Industry: "SaaS" },
    { "First Name": "Duplicate", "Last Name": "Contact", Email: "morgan@northstar.io", "Job Title": "CTO", Company: "Northstar Cloud", "Company Domain": "northstar.io", Industry: "SaaS" },
  ];
  const { leads, summary } = preprocessRows(rows);
  const processed = leads.map((lead) => qualifyLead(lead, demoIcp));
  const now = new Date().toISOString();
  return {
    id: "sample-campaign", name: "Northstar · SaaS expansion", createdAt: now, updatedAt: now,
    status: "complete", fileName: "northstar-prospects.csv", icpFileName: "northstar-icp.pdf",
    icpText: demoIcp, companyPrompt: createPrompts(demoIcp).company, titlePrompt: createPrompts(demoIcp).title,
    progress: processed.length, leads: processed, importErrors: [], summary: summarizeLeads(summary.imported, summary, processed),
  };
}

function statusLabel(status: Lead["status"]) {
  const labels: Record<Lead["status"], string> = {
    pending: "Queued", blank_email: "Blank email", malformed_email: "Invalid email", duplicate_email: "Duplicate",
    company_no_fit: "Company no-fit", title_no_fit: "Title no-fit", personal_email: "Personal email",
    domain_mismatch: "Domain mismatch", qualified: "Qualified",
  };
  return labels[status];
}

function extractPdfText(file: File) {
  return import("pdfjs-dist").then(async (pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
    const data = new Uint8Array(await file.arrayBuffer());
    const pdf = await pdfjs.getDocument({ data }).promise;
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
    }
    return pages.join("\n").trim();
  });
}

async function getModelScores(campaign: Campaign, leads: Lead[]) {
  const scores = new Map<string, { companyFit: boolean; titleFit: boolean }>();
  if (process.env.NEXT_PUBLIC_AI_ENABLED !== "true" || !leads.length) return scores;
  try {
    const response = await fetch("/api/score", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyPrompt: campaign.companyPrompt, titlePrompt: campaign.titlePrompt, leads }),
    });
    if (!response.ok) return scores;
    const result = await response.json() as { configured?: boolean; results?: { id: string; companyFit: boolean; titleFit: boolean }[] };
    if (result.configured) {
      for (const decision of result.results ?? []) scores.set(decision.id, decision);
    }
  } catch {
    return scores;
  }
  return scores;
}

function Metric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className={`metric metric-${tone}`}><div className="metric-top"><span className="metric-label">{label}</span><span className="metric-mark" /></div><strong>{value.toLocaleString()}</strong></div>;
}

function FitResult({ value }: { value: boolean | null }) {
  if (value === null) return <span className="fit-result fit-pending">—</span>;
  return <span className={`fit-result ${value ? "fit-yes" : "fit-no"}`}><span>{value ? "✓" : "×"}</span>{value ? "Fit" : "No fit"}</span>;
}

export default function Workspace() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [section, setSection] = useState<Section>("campaigns");
  const [showCreate, setShowCreate] = useState(false);
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [campaignName, setCampaignName] = useState("");
  const [icpText, setIcpText] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [icpFile, setIcpFile] = useState<File | null>(null);
  const [promptDraft, setPromptDraft] = useState<{ campaignId: string; company: string; title: string } | null>(null);
  const [savingPrompts, setSavingPrompts] = useState(false);
  const activeRun = useRef(false);
  const pauseRequested = useRef(false);

  useEffect(() => {
    let active = true;
    getCampaigns().then(async (saved) => {
      if (!active) return;
      if (saved.length) {
        const restored = saved.map(recoverInterruptedCampaign);
        await Promise.all(restored.filter((campaign, index) => campaign.status !== saved[index].status).map(async (campaign) => {
          await saveCampaign(campaign);
          await syncCampaign(campaign).catch(() => undefined);
        }));
        restored.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setCampaigns(restored);
        setSelectedId(restored[0].id);
      } else {
        const sample = demoCampaign();
        await saveCampaign(sample);
        if (active) {
          setCampaigns([sample]);
          setSelectedId(sample.id);
        }
      }
    }).catch(() => setToast("Campaign storage could not be opened in this browser."));
    return () => { active = false; };
  }, []);

  const activeCampaign = campaigns.find((campaign) => campaign.id === selectedId) ?? campaigns[0];
  const companyPrompt = promptDraft && promptDraft.campaignId === activeCampaign?.id ? promptDraft.company : activeCampaign?.companyPrompt ?? "";
  const titlePrompt = promptDraft && promptDraft.campaignId === activeCampaign?.id ? promptDraft.title : activeCampaign?.titlePrompt ?? "";
  const qualifiedLeads = useMemo(() => activeCampaign?.leads.filter((lead) => lead.status === "qualified") ?? [], [activeCampaign]);
  const visibleLeads = useMemo(() => {
    const leads = section === "qualified" ? qualifiedLeads : activeCampaign?.leads ?? [];
    const query = search.trim().toLowerCase();
    return leads.filter((lead) => {
      const matchesSearch = !query || [lead.fullName, lead.email, lead.company, lead.title].some((value) => value.toLowerCase().includes(query));
      return matchesSearch && (statusFilter === "all" || lead.status === statusFilter);
    });
  }, [activeCampaign, qualifiedLeads, search, section, statusFilter]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!csvFile) {
      setToast("Choose a leads CSV to continue.");
      return;
    }
    setBusy(true);
    try {
      let profile = icpText.trim();
      let profileFileName = "";
      if (icpFile) {
        profile = await extractPdfText(icpFile);
        profileFileName = icpFile.name;
      }
      if (!profile) {
        setToast("Add ICP text or upload an ICP PDF.");
        return;
      }
      const parsed = await new Promise<Papa.ParseResult<Record<string, string>>>((resolve, reject) => {
        Papa.parse<Record<string, string>>(csvFile, {
          header: true, skipEmptyLines: "greedy", worker: true, complete: resolve, error: reject,
        });
      });
      const rows = parsed.data.filter((row) => Object.values(row).some((value) => String(value ?? "").trim()));
      const { leads, summary } = preprocessRows(rows);
      const prompts = createPrompts(profile);
      const now = new Date().toISOString();
      const campaign: Campaign = {
        id: crypto.randomUUID(), name: campaignName.trim() || csvFile.name.replace(/\.csv$/i, ""),
        createdAt: now, updatedAt: now, status: "ready", fileName: csvFile.name, icpFileName: profileFileName,
        icpText: profile, companyPrompt: prompts.company, titlePrompt: prompts.title,
        progress: 0, leads,
        importErrors: parsed.errors.map((error) => `Record ${typeof error.row === "number" ? error.row + 1 : "?"} (${error.code}): ${error.message}`),
        summary,
      };
      await saveCampaign(campaign);
      await syncCampaign(campaign, "all").catch(() => setToast("Imported locally. Neon could not be reached; local data is safe."));
      setCampaigns((current) => [campaign, ...current]);
      setSelectedId(campaign.id);
      setShowCreate(false);
      setSection("campaigns");
      setCampaignName("");
      setIcpText("");
      setCsvFile(null);
      setIcpFile(null);
      setToast(`${rows.length.toLocaleString()} rows imported${parsed.errors.length ? ` · ${parsed.errors.length} row warnings` : ""}.`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : "The files could not be read.");
    } finally {
      setBusy(false);
    }
  }

  async function updateCampaign(updated: Campaign, leadRange?: { start: number; end: number }) {
    const next = { ...updated, updatedAt: new Date().toISOString() };
    await saveCampaign(next);
    setCampaigns((current) => current.map((campaign) => campaign.id === next.id ? next : campaign));
    await syncCampaign(next, leadRange).catch(() => setToast("Saved locally. The latest Neon sync did not complete."));
  }

  async function runCampaign(campaign: Campaign) {
    if (activeRun.current) return;
    activeRun.current = true;
    pauseRequested.current = false;
    const dropped = campaign.summary;
    let leads = campaign.leads;
    try {
      await updateCampaign({ ...campaign, status: "running" });
      for (let start = campaign.progress; start < leads.length; start += 250) {
        if (pauseRequested.current) {
          await updateCampaign({ ...campaign, status: "paused", progress: start, leads, summary: summarizeLeads(dropped.imported, dropped, leads) });
          return;
        }
        const progress = Math.min(start + 250, leads.length);
        const batch = leads.slice(start, progress).filter((lead) => lead.status === "pending");
        const decisions = await getModelScores(campaign, batch);
        const processed = new Map(batch.map((lead) => [lead.id, qualifyLead(lead, campaign.icpText, decisions.get(lead.id))]));
        leads = leads.map((lead, index) => index >= start && index < progress ? processed.get(lead.id) ?? lead : lead);
        await updateCampaign({ ...campaign, status: "running", progress, leads, summary: summarizeLeads(dropped.imported, dropped, leads) }, { start, end: progress });
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
      const completed: Campaign = { ...campaign, status: "complete", progress: leads.length, leads, summary: summarizeLeads(dropped.imported, dropped, leads) };
      await updateCampaign(completed);
      setToast(`${completed.summary.finalQualified.toLocaleString()} leads qualified.`);
    } catch {
      setToast("The last completed batch was saved. Resume to continue processing.");
    } finally {
      activeRun.current = false;
    }
  }

  async function savePrompts() {
    if (!activeCampaign) return;
    setSavingPrompts(true);
    await updateCampaign({ ...activeCampaign, companyPrompt, titlePrompt });
    setSavingPrompts(false);
    setToast("Qualification prompts saved.");
  }

  async function removeCampaign(campaign: Campaign) {
    if (!window.confirm(`Delete “${campaign.name}” and its local lead data?`)) return;
    await deleteCampaign(campaign.id);
    await deleteRemoteCampaign(campaign.id).catch(() => setToast("Campaign removed locally; Neon could not be reached."));
    const remaining = campaigns.filter((item) => item.id !== campaign.id);
    setCampaigns(remaining);
    if (selectedId === campaign.id) setSelectedId(remaining[0]?.id ?? "");
    setToast("Campaign deleted from this browser.");
  }

  function exportQualified() {
    if (!activeCampaign || !qualifiedLeads.length) return;
    const blob = new Blob([buildQualifiedCsv(qualifiedLeads)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${activeCampaign.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-qualified.csv`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const summary = activeCampaign?.summary ?? emptySummary();
  const isProcessing = activeCampaign?.status === "running";
  const canRun = Boolean(activeCampaign && activeCampaign.leads.length && activeCampaign.status !== "complete");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#workspace" aria-label="Roister workspace"><span className="brand-mark"><Activity size={18} strokeWidth={2.5} /></span><span>roister<span className="brand-period">.</span></span><span className="brand-workspace">WORKSPACE</span></a>
        <div className="workspace-switcher"><div className="workspace-avatar">R</div><div className="workspace-copy"><strong>Revenue team</strong><span>Growth workspace</span></div><ChevronDown size={15} /></div>
        <div className="nav-caption">WORKSPACE</div>
        <nav className="primary-nav" aria-label="Workspace navigation">
          <button className={section === "campaigns" ? "nav-item active" : "nav-item"} onClick={() => setSection("campaigns")}><LayoutDashboard size={17} />Campaigns</button>
          <button className={section === "qualified" ? "nav-item active" : "nav-item"} onClick={() => setSection("qualified")}><ShieldCheck size={17} />Qualified leads<span className="nav-count">{qualifiedLeads.length}</span></button>
          <button className={section === "prompts" ? "nav-item active" : "nav-item"} onClick={() => setSection("prompts")}><Sparkles size={17} />Fit prompts</button>
        </nav>
        <div className="campaign-nav-head"><span className="nav-caption">CAMPAIGNS</span><button className="icon-button small" aria-label="Create campaign" title="Create campaign" onClick={() => setShowCreate(true)}><Plus size={16} /></button></div>
        <div className="campaign-nav-list">{campaigns.map((campaign) => <button key={campaign.id} className={campaign.id === activeCampaign?.id ? "campaign-nav active" : "campaign-nav"} onClick={() => { setSelectedId(campaign.id); setSection("campaigns"); }}><span className="campaign-dot" data-status={campaign.status} /><span className="campaign-nav-name">{campaign.name}</span><span className="campaign-nav-total">{campaign.summary.imported.toLocaleString()}</span></button>)}</div>
        <div className="sidebar-bottom"><div className="storage-note"><span className="storage-indicator" /><span>{process.env.NEXT_PUBLIC_ENABLE_CLOUD_STORAGE === "true" ? "Cloud + local storage" : "Stored on this device"}</span><span title="Campaign data is saved locally in this browser."><CircleHelp size={13} /></span></div><button className="nav-item"><Settings2 size={17} />Settings</button><div className="user-profile"><div className="user-avatar">JD</div><div className="workspace-copy"><strong>Jordan Davis</strong><span>Workspace admin</span></div><ChevronDown size={15} /></div></div>
      </aside>

      <main className="main-area" id="workspace">
        <header className="topbar"><div className="breadcrumbs"><span>Revenue team</span><span className="crumb-slash">/</span><strong>{section === "qualified" ? "Qualified leads" : section === "prompts" ? "Fit prompts" : "Campaigns"}</strong></div><div className="topbar-actions"><span className="local-badge"><span />LOCAL WORKSPACE</span><button className="avatar-button" title="Jordan Davis">JD</button></div></header>
        <div className="page-content">
          <div className="page-heading"><div><div className="eyebrow"><span className="eyebrow-rule" />LEAD OPERATIONS</div><h1>{section === "qualified" ? "Qualified leads" : section === "prompts" ? "Fit prompts" : "Qualification workspace"}</h1><p>{section === "prompts" ? "Review and tune the instructions behind your qualification runs." : "Build a clean, campaign-ready list from your ICP and prospect data."}</p></div><button className="button button-primary" onClick={() => setShowCreate(true)}><Plus size={16} />New campaign</button></div>

          {campaigns.length > 0 && activeCampaign ? <>
            <section className="campaign-banner">
              <div className="campaign-banner-left"><div className="campaign-symbol"><Gauge size={18} /></div><div><div className="campaign-kicker">ACTIVE CAMPAIGN <span className={`live-pill ${activeCampaign.status}`}>{activeCampaign.status === "complete" ? "COMPLETE" : activeCampaign.status.toUpperCase()}</span></div><h2>{activeCampaign.name}</h2><div className="campaign-meta"><span><FileSpreadsheet size={13} />{activeCampaign.fileName || "No CSV attached"}</span><span><FileText size={13} />{activeCampaign.icpFileName || "ICP brief added"}</span><span>Updated {new Date(activeCampaign.updatedAt).toLocaleDateString()}</span></div></div></div>
              <div className="campaign-actions">{activeCampaign.status === "complete" && <button className="button button-secondary" onClick={exportQualified} disabled={!qualifiedLeads.length}><ArrowDownToLine size={15} />Export CSV</button>}{canRun && !isProcessing && <button className="button button-primary" onClick={() => void runCampaign(activeCampaign)}><Play size={14} />{activeCampaign.status === "paused" ? "Resume run" : "Run qualification"}<ArrowRight size={14} /></button>}{isProcessing && <button className="button button-secondary" onClick={() => { pauseRequested.current = true; }}><Pause size={14} />Pause run</button>}<button className="icon-button" title="Delete campaign" aria-label="Delete campaign" onClick={() => void removeCampaign(activeCampaign)}><X size={16} /></button></div>
            </section>

            {!!activeCampaign.importErrors?.length && <details className="import-errors"><summary>{activeCampaign.importErrors.length} row import warning{activeCampaign.importErrors.length === 1 ? "" : "s"}</summary><ul>{activeCampaign.importErrors.map((error, index) => <li key={`${index}-${error}`}>{error}</li>)}</ul></details>}

            <section className="pipeline-section" aria-label="Qualification pipeline">
              <div className="section-heading"><div><h3>Pipeline status</h3><span>Batch processing · checkpointed every 250 leads</span></div><span className="pipeline-progress-label">{activeCampaign.progress.toLocaleString()} <span>/ {activeCampaign.leads.length.toLocaleString()} processed</span></span></div>
              <div className="progress-track"><div className="progress-fill" style={{ width: `${activeCampaign.leads.length ? Math.round((activeCampaign.progress / activeCampaign.leads.length) * 100) : activeCampaign.status === "complete" ? 100 : 0}%` }} /></div>
              <div className="pipeline-steps"><div className="pipeline-step done"><span className="step-icon"><Check size={13} /></span><div><strong>Preprocessing</strong><small>{summary.remaining.toLocaleString()} valid</small></div></div><div className="step-connector" /><div className={summary.companyFit || isProcessing ? "pipeline-step done" : "pipeline-step"}><span className="step-icon">02</span><div><strong>Company fit</strong><small>{summary.companyFit.toLocaleString()} fit</small></div></div><div className="step-connector" /><div className={summary.titleFit || isProcessing ? "pipeline-step done" : "pipeline-step"}><span className="step-icon">03</span><div><strong>Title fit</strong><small>{summary.titleFit.toLocaleString()} fit</small></div></div><div className="step-connector" /><div className={activeCampaign.status === "complete" ? "pipeline-step done" : "pipeline-step"}><span className="step-icon">04</span><div><strong>Data checks</strong><small>{summary.finalQualified.toLocaleString()} ready</small></div></div></div>
            </section>

            {section === "prompts" ? <section className="prompt-workspace">
              <div className="section-heading prompt-heading"><div><h3>Qualification instructions</h3><span>Generated from {activeCampaign.icpFileName || "your ICP brief"} · edit before the next run</span></div><button className="button button-secondary" onClick={() => { const prompts = createPrompts(activeCampaign.icpText); setPromptDraft({ campaignId: activeCampaign.id, company: prompts.company, title: prompts.title }); }}><Sparkles size={15} />Regenerate</button></div>
              <label className="prompt-field"><span><b>01</b> Company-fit prompt</span><textarea value={companyPrompt} onChange={(event) => setPromptDraft({ campaignId: activeCampaign.id, company: event.target.value, title: titlePrompt })} rows={7} /></label>
              <label className="prompt-field"><span><b>02</b> Title-fit prompt</span><textarea value={titlePrompt} onChange={(event) => setPromptDraft({ campaignId: activeCampaign.id, company: companyPrompt, title: event.target.value })} rows={7} /></label>
              <div className="prompt-footer"><span><CircleHelp size={14} />{process.env.NEXT_PUBLIC_AI_ENABLED === "true" ? "Chat model scoring is enabled; rules take over if a batch cannot be scored." : "Rules-based scoring is active. Configure a chat API to use these prompts for scoring."}</span><button className="button button-primary" onClick={() => void savePrompts()} disabled={savingPrompts}>{savingPrompts ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}{savingPrompts ? "Saving" : "Save prompts"}</button></div>
            </section> : <>
              <section className="metrics-section"><div className="section-heading metrics-heading"><div><h3>Processing summary</h3><span>Counts update as each batch clears the pipeline</span></div><span className="rules-note"><ShieldCheck size={14} />All checks recorded</span></div>
                <div className="metrics-grid"><Metric label="Imported leads" value={summary.imported} tone="ink" /><Metric label="Blank emails" value={summary.blankEmails} tone="coral" /><Metric label="Malformed emails" value={summary.malformedEmails} tone="coral" /><Metric label="Duplicate emails" value={summary.duplicateEmails} tone="coral" /><Metric label="After preprocessing" value={summary.remaining} tone="mint" /><Metric label="Company fit" value={summary.companyFit} tone="mint" /><Metric label="Company no-fit" value={summary.companyNoFit} tone="muted" /><Metric label="Title fit" value={summary.titleFit} tone="mint" /><Metric label="Title no-fit" value={summary.titleNoFit} tone="muted" /><Metric label="Personal emails" value={summary.personalEmails} tone="coral" /><Metric label="Domain mismatch" value={summary.domainMismatches} tone="coral" /><Metric label="Final qualified" value={summary.finalQualified} tone="gold" /></div>
              </section>
              <section className="leads-section">
                <div className="leads-heading"><div className="section-heading compact"><div><h3>{section === "qualified" ? "Qualified contacts" : "Lead review"}</h3><span>{section === "qualified" ? `${qualifiedLeads.length.toLocaleString()} leads passed all checks` : `${activeCampaign.leads.length.toLocaleString()} unique, valid emails`}</span></div></div>
                  <div className="table-tools"><label className="search-box"><Search size={15} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search leads" aria-label="Search leads" /></label><label className="filter-select"><Filter size={14} /><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter by status"><option value="all">All statuses</option><option value="qualified">Qualified</option><option value="company_no_fit">Company no-fit</option><option value="title_no_fit">Title no-fit</option><option value="personal_email">Personal email</option><option value="domain_mismatch">Domain mismatch</option></select><ChevronDown size={13} /></label></div>
                </div>
                <div className="table-wrap"><table><thead><tr><th>CONTACT</th><th>COMPANY</th><th>JOB TITLE</th><th>EMAIL</th><th>COMPANY FIT</th><th>TITLE FIT</th><th>DATA CHECK</th></tr></thead><tbody>
                  {visibleLeads.slice(0, 100).map((lead) => <tr key={lead.id}><td><div className="contact-cell"><span className="contact-avatar">{(lead.fullName || lead.email).split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase()}</span><div><strong>{lead.fullName || "Unknown contact"}</strong><small>{lead.location || "Location not provided"}</small></div></div></td><td><div className="company-cell"><strong>{lead.company || "Unknown company"}</strong><small>{lead.industry || lead.companyDomain || "—"}</small></div></td><td className="title-cell">{lead.title || "—"}</td><td className="email-cell">{lead.email}</td><td><FitResult value={lead.companyFit} /></td><td><FitResult value={lead.titleFit} /></td><td><span className={`status-tag ${lead.status === "qualified" ? "status-good" : lead.status === "pending" ? "status-pending" : "status-muted"}`}><span />{statusLabel(lead.status)}</span></td></tr>)}
                  {!visibleLeads.length && <tr><td className="empty-table" colSpan={7}>No leads match this view.</td></tr>}
                </tbody></table></div>
                {visibleLeads.length > 100 && <div className="table-footnote">Showing 100 of {visibleLeads.length.toLocaleString()} leads. Export the qualified list for the full dataset.</div>}
              </section>
            </>}
          </> : <section className="empty-state"><div className="empty-icon"><FileSpreadsheet size={24} /></div><h2>Your next list starts here.</h2><p>Bring a lead CSV and an ICP brief together. Roister will clean, qualify, and prepare the contacts for outreach.</p><button className="button button-primary" onClick={() => setShowCreate(true)}><Plus size={16} />Create a campaign</button></section>}
          <footer className="page-footer"><span>ROISTER <span>·</span> QUALIFICATION WORKSPACE</span><span>Local browser storage <span>·</span> {campaigns.length} campaign{campaigns.length === 1 ? "" : "s"}</span></footer>
        </div>
      </main>

      {showCreate && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowCreate(false); }}><form className="create-modal" onSubmit={(event) => void createCampaign(event)}>
        <div className="modal-header"><div><div className="eyebrow"><span className="eyebrow-rule" />NEW WORKFLOW</div><h2>Create a campaign</h2><p>Start with a prospect list and an ideal customer profile.</p></div><button type="button" className="icon-button" aria-label="Close dialog" onClick={() => setShowCreate(false)}><X size={17} /></button></div>
        <label className="form-label">Campaign name<input value={campaignName} onChange={(event) => setCampaignName(event.target.value)} placeholder="e.g. Q4 SaaS expansion" /></label>
        <div className="file-inputs">
          <label className="upload-field"><input type="file" accept=".csv,text/csv" onChange={(event) => setCsvFile(event.target.files?.[0] ?? null)} /><span className="upload-icon"><FileSpreadsheet size={18} /></span><strong>{csvFile?.name ?? "Lead list CSV"}</strong><small>{csvFile ? `${(csvFile.size / 1024).toFixed(0)} KB · ready to import` : "Choose a CSV file"}</small><span className="upload-action">{csvFile ? "Replace file" : "Browse files"}<Upload size={13} /></span></label>
          <label className="upload-field"><input type="file" accept=".pdf,application/pdf" onChange={(event) => setIcpFile(event.target.files?.[0] ?? null)} /><span className="upload-icon pdf"><FileText size={18} /></span><strong>{icpFile?.name ?? "ICP profile PDF"}</strong><small>{icpFile ? `${(icpFile.size / 1024).toFixed(0)} KB · text will be extracted` : "Optional if you enter ICP text"}</small><span className="upload-action">{icpFile ? "Replace file" : "Browse files"}<Upload size={13} /></span></label>
        </div>
        <label className="form-label">ICP brief<textarea value={icpText} onChange={(event) => setIcpText(event.target.value)} placeholder="Paste the ICP criteria here, or upload a PDF above." rows={4} /></label>
        <div className="modal-note"><ShieldCheck size={15} /><span>CSV and PDF parsing happen in your browser. {process.env.NEXT_PUBLIC_ENABLE_CLOUD_STORAGE === "true" ? "Campaigns sync to your configured Neon database." : "Campaigns are saved to this browser."}</span></div>
        <div className="modal-actions"><button type="button" className="button button-secondary" onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={15} /> : <ArrowRight size={15} />}{busy ? "Importing" : "Import and review"}</button></div>
      </form></div>}
      {toast && <div className="toast" role="status"><CheckCircle2 size={16} />{toast}<button className="toast-close" aria-label="Dismiss notification" onClick={() => setToast("")}><X size={14} /></button></div>}
    </div>
  );
}
