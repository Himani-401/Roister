import { getDatabase } from "@/lib/server-db";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const sql = await getDatabase();
  if (!sql) return Response.json({ error: "DATABASE_URL is not configured." }, { status: 503 });

  const { id } = await context.params;
  const body = await request.json();
  const start = Number(body?.start);
  const leads = body?.leads;
  if (!Number.isInteger(start) || start < 0 || !Array.isArray(leads) || leads.length > 500) {
    return Response.json({ error: "A non-negative start and up to 500 leads are required." }, { status: 400 });
  }

  await sql`
    INSERT INTO campaign_leads (campaign_id, ordinal, payload)
    SELECT ${id}, ${start} + item.ordinality::integer - 1, item.payload
    FROM jsonb_array_elements(${JSON.stringify(leads)}::jsonb) WITH ORDINALITY AS item(payload, ordinality)
    ON CONFLICT (campaign_id, ordinal) DO UPDATE SET payload = EXCLUDED.payload
  `;
  return Response.json({ ok: true, count: leads.length });
}
