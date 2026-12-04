export const maxDuration = 30;

type FitResult = { id: string; companyFit: boolean; titleFit: boolean };

export async function POST(request: Request) {
  const apiKey = process.env.AI_API_KEY;
  if (!apiKey) return Response.json({ configured: false, results: [] });

  const body = await request.json();
  if (!Array.isArray(body?.leads) || body.leads.length > 250) {
    return Response.json({ error: "Send a batch of up to 250 leads." }, { status: 400 });
  }

  const endpoint = process.env.AI_API_BASE_URL || "https://api.openai.com/v1/chat/completions";
  const model = process.env.AI_MODEL || "gpt-4o-mini";
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You classify sales leads against the supplied, user-authored company-fit and title-fit prompts. Return strict JSON with a results array. Each result must contain id, companyFit (boolean), and titleFit (boolean). Assess only the fields supplied. Do not infer missing facts.",
          },
          {
            role: "user",
            content: JSON.stringify({
              companyFitPrompt: body.companyPrompt,
              titleFitPrompt: body.titlePrompt,
              leads: body.leads.map((lead: Record<string, unknown>) => ({
                id: lead.id,
                company: lead.company,
                industry: lead.industry,
                employeeCount: lead.employees,
                companyDescription: lead.description,
                location: lead.location,
                title: lead.title,
              })),
            }),
          },
        ],
      }),
    });
    if (!response.ok) return Response.json({ error: "The configured chat model could not score this batch." }, { status: 502 });

    const completion = await response.json();
    const content = completion.choices?.[0]?.message?.content;
    if (typeof content !== "string") return Response.json({ error: "The chat model returned an empty response." }, { status: 502 });
    const parsed = JSON.parse(content) as { results?: FitResult[] };
    const validIds = new Set(body.leads.map((lead: { id: string }) => lead.id));
    const results = Array.isArray(parsed.results)
      ? parsed.results.filter((item) => validIds.has(item.id) && typeof item.companyFit === "boolean" && typeof item.titleFit === "boolean")
      : [];
    return Response.json({ configured: true, results });
  } catch {
    return Response.json({ error: "The configured chat model request failed." }, { status: 502 });
  }
}
