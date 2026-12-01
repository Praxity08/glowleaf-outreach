// One place for Gemini calls: JSON output, timeouts, retries, model fallback and a
// circuit breaker so a broken API never stalls the agent.
import { geminiConfig } from "./config";

let pausedUntil = 0;

export const aiAvailable = () => Boolean(geminiConfig()) && Date.now() >= pausedUntil;

export class AiUnavailable extends Error {}

export async function geminiJSON<T>(prompt: string, schema: object, opts: { temperature?: number; timeoutMs?: number } = {}): Promise<T> {
  const cfg = geminiConfig();
  if (!cfg) throw new AiUnavailable("AI not configured");
  if (Date.now() < pausedUntil) throw new AiUnavailable("AI paused after a recent failure");
  let lastErr: unknown;
  for (const [mi, model] of cfg.models.entries()) {
    for (let attempt = 0; attempt < (mi === 0 ? 2 : 1); attempt++) {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), opts.timeoutMs ?? 8_000);
      try {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          signal: ac.signal,
          headers: { "content-type": "application/json", "x-goog-api-key": cfg.key },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: opts.temperature ?? 0, responseMimeType: "application/json", responseSchema: schema },
          }),
        });
        if (!res.ok) {
          lastErr = new Error(`${model}: HTTP ${res.status}`);
          if (res.status === 429 || res.status >= 500) {
            await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
            continue;
          }
          break; // other 4xx: try the next model
        }
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("");
        return JSON.parse(text) as T;
      } catch (e) {
        lastErr = e;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  pausedUntil = Date.now() + 90_000;
  throw new AiUnavailable(lastErr instanceof Error ? lastErr.message : "Gemini call failed");
}
