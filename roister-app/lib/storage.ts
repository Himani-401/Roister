import { openDB } from "idb";
import type { Campaign } from "./types";

const databaseName = "roister-campaigns";
const databaseVersion = 1;
const cloudEnabled = process.env.NEXT_PUBLIC_ENABLE_CLOUD_STORAGE === "true";

let database: ReturnType<typeof openDB> | undefined;

function getDatabase() {
  database ??= openDB(databaseName, databaseVersion, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("campaigns")) {
        db.createObjectStore("campaigns", { keyPath: "id" });
      }
    },
  });
  return database;
}

export async function getCampaigns() {
  const db = await getDatabase();
  const localCampaigns = await db.getAll("campaigns") as Campaign[];
  if (!cloudEnabled) return localCampaigns;

  try {
    const response = await fetch("/api/campaigns", { cache: "no-store" });
    if (!response.ok) return localCampaigns;
    const remoteCampaigns = await response.json() as Campaign[];
    for (const campaign of remoteCampaigns) await db.put("campaigns", campaign);
    const merged = new Map(localCampaigns.map((campaign) => [campaign.id, campaign]));
    for (const campaign of remoteCampaigns) {
      const local = merged.get(campaign.id);
      if (!local || campaign.updatedAt > local.updatedAt) merged.set(campaign.id, campaign);
    }
    return [...merged.values()];
  } catch {
    return localCampaigns;
  }
}

export async function saveCampaign(campaign: Campaign) {
  const db = await getDatabase();
  await db.put("campaigns", campaign);
}

export async function deleteCampaign(id: string) {
  const db = await getDatabase();
  await db.delete("campaigns", id);
}

export async function syncCampaign(campaign: Campaign, leadRange?: { start: number; end: number } | "all") {
  if (!cloudEnabled) return;
  const { leads, ...metadata } = campaign;
  const response = await fetch("/api/campaigns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ campaign: metadata }),
  });
  if (!response.ok) throw new Error("Campaign metadata could not be synced.");

  const ranges = leadRange === "all"
    ? Array.from({ length: Math.ceil(leads.length / 250) }, (_, index) => ({ start: index * 250, end: Math.min((index + 1) * 250, leads.length) }))
    : leadRange ? [leadRange] : [];
  for (const range of ranges) {
    const batch = leads.slice(range.start, range.end);
    if (!batch.length) continue;
    const batchResponse = await fetch(`/api/campaigns/${campaign.id}/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ start: range.start, leads: batch }),
    });
    if (!batchResponse.ok) throw new Error("A lead batch could not be synced.");
  }
}

export async function deleteRemoteCampaign(id: string) {
  if (!cloudEnabled) return;
  const response = await fetch(`/api/campaigns/${id}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Campaign could not be removed from Neon.");
}
