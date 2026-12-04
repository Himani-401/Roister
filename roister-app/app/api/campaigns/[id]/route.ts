import { getDatabase } from "@/lib/server-db";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const sql = await getDatabase();
  if (!sql) return Response.json({ error: "DATABASE_URL is not configured." }, { status: 503 });

  const { id } = await context.params;
  await sql`DELETE FROM campaigns WHERE id = ${id}`;
  return Response.json({ ok: true });
}
