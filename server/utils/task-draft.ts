import { draftSchema, type Task } from "../../shared/domain";
export function verifyDraft(value: unknown, evidence: Task[]): Task[] {
  const parsed = draftSchema.parse(value);
  const required = new Set(evidence.map((e) => e.code));
  if (
    parsed.length !== required.size ||
    new Set(parsed.map((p) => p.code)).size !== parsed.length ||
    parsed.some((p) => !required.has(p.code))
  )
    throw new Error("Draft evidence does not match current findings");
  return parsed;
}
export async function generateDraft(
  evidence: Task[],
  key: string,
  model: string,
  fetcher: typeof fetch = fetch,
) {
  if (!key || !model || !evidence.length)
    return { mode: "template", tasks: evidence };
  try {
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error("Invalid model");
    const response = await fetcher(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        signal: AbortSignal.timeout(12000),
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    "Rewrite these administrative task titles for dental front-desk staff. Return all evidence codes once. Do not provide clinical advice or invent patient information. Evidence: " +
                    JSON.stringify(evidence),
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0,
            responseMimeType: "application/json",
            responseJsonSchema: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  code: {
                    type: "string",
                    enum: ["forms", "insurance", "contact"],
                  },
                  title: { type: "string" },
                },
                required: ["code", "title"],
                additionalProperties: false,
              },
            },
          },
        }),
      },
    );
    if (!response.ok) throw new Error("Provider unavailable");
    const data: any = await response.json();
    const text = data.candidates?.[0]?.content?.parts
      ?.map((p: any) => p.text || "")
      .join("");
    return { mode: "gemini", tasks: verifyDraft(JSON.parse(text), evidence) };
  } catch {
    return { mode: "template-fallback", tasks: evidence };
  }
}
