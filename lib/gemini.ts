const DAILY_CAP = 500; // global safety cap, well under the free quota
let day = "";
let used = 0;

export function geminiAvailable() {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; used = 0; }
  return Boolean(process.env.GEMINI_API_KEY) && used < DAILY_CAP;
}

export async function askGemini(question: string, repo: string, context: string): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !geminiAvailable()) return null;
  used++;
  const model = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const system =
    "You are GitGrep's code assistant. Answer the developer's question about code concisely and accurately. " +
    "Use the provided GitHub search snippets as evidence when relevant, and say so when they are not enough. " +
    "Never invent file paths or APIs. Answer in the same language as the question. Use short markdown.";
  const prompt = `Repository/search: ${repo || "n/a"}\n\nSnippets:\n${context || "(none)"}\n\nQuestion: ${question}`;
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: { maxOutputTokens: 1200, temperature: 0.3 },
        }),
        signal: AbortSignal.timeout(25000),
      }
    );
    if (!res.ok) { console.error("Gemini error status", res.status); return null; }
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("").trim();
    return text || null;
  } catch (e) {
    console.error("Gemini request failed", e);
    return null;
  }
}
