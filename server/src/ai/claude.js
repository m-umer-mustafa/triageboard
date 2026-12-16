import Anthropic from "@anthropic-ai/sdk";
import { claudeClient } from "./userKey.js";

// Optional: with an Anthropic API key (the visitor's own, or ANTHROPIC_API_KEY
// on the server), Claude writes subtasks specific to the issue. Without one,
// TriageBoard uses bullet points or a checklist per label.
export async function claudeSubtasks(title, description, key) {
  const client = claudeClient(key);
  if (!client) return null;
  try {
    const response = await client.beta.messages.create({
      model: "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: {
        effort: "low",
        format: {
          type: "json_schema",
          schema: { type: "object", properties: { subtasks: { type: "array", items: { type: "string" } } }, required: ["subtasks"], additionalProperties: false },
        },
      },
      system: "You break software issues into 3-6 concrete, verifiable subtasks for a small team. Each subtask is one short imperative sentence.",
      messages: [{ role: "user", content: `Issue: ${title}\n\n${description}`.slice(0, 4000) }],
    });
    if (response.stop_reason === "refusal") return null;
    const text = response.content.find((b) => b.type === "text")?.text;
    return text ? JSON.parse(text).subtasks.slice(0, 8) : null;
  } catch (error) {
    if (error instanceof Anthropic.APIError) console.warn(`[claude] API error ${error.status}`);
    else console.warn("[claude] request failed:", error.message);
    return null;
  }
}
