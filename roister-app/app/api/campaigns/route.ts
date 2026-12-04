import { getDatabase } from "@/lib/server-db";

export async function GET() {
  const sql = await getDatabase();
  if (!sql) return Response.json({ error: "DATABASE_URL is not configured." }, { status: 503 });

  const records = await sql`
    SELECT campaign.metadata,
      COALESCE(jsonb_agg(lead.payload ORDER BY lead.ordinal) FILTER (WHERE lead.ordinal IS NOT NULL), '[]'::jsonb) AS leads
    FROM campaigns AS campaign
    LEFT JOIN campaign_leads AS lead ON lead.campaign_id = campaign.id
    GROUP BY campaign.id
    ORDER BY campaign.updated_at DESC
  `;
  return Response.json(records.map((record) => ({ ...record.metadata, leads: record.leads })));
}

export async function POST(request: Request) {
  const sql = await getDatabase();
  if (!sql) return Response.json({ error: "DATABASE_URL is not configured." }, { status: 503 });

  const body = await request.json();
  const campaign = body?.campaign;
  if (typeof campaign?.id !== "string" || typeof campaign?.name !== "string") {
    return Response.json({ error: "Campaign id and name are required." }, { status: 400 });
  }

  const metadata = { ...campaign };
  delete metadata.leads;
  await sql`
    INSERT INTO campaigns (id, name, metadata, updated_at)
    VALUES (${campaign.id}, ${campaign.name}, ${JSON.stringify(metadata)}::jsonb, now())
    ON CONFLICT (id) DO UPDATE SET
      name = EXCLUDED.name,
      metadata = EXCLUDED.metadata,
      updated_at = now()
  `;
  return Response.json({ ok: true });
}
