import OpenAI from "openai";
import { pool } from "../../db/pool.js";

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export class OnchainSummarizer {
  async run(): Promise<void> {
    const result = await pool.query(`
      SELECT
        id,
        chain,
        watched_address,
        event_type,
        severity,
        score,
        confidence,
        risk_level,
        title,
        summary,
        signal_reason,
        suggested_action,
        metric_value,
        evidence_json
      FROM onchain_detected_events
      WHERE ai_summary IS NULL
      ORDER BY score DESC, created_at DESC
      LIMIT 10
    `);

    for (const row of result.rows) {
      const aiSummary = await this.generateSummary(row);

      await pool.query(
        `
        UPDATE onchain_detected_events
        SET ai_summary = $1
        WHERE id = $2
        `,
        [aiSummary, row.id],
      );

      console.log(`Summarized event ${row.id}`);
    }
  }

  private async generateSummary(event: {
    chain: string;
    watched_address: string;
    event_type: string;
    severity: string;
    score: string;
    confidence: string;
    risk_level: string;
    title: string;
    summary: string;
    signal_reason: string | null;
    suggested_action: string | null;
    metric_value: string;
    evidence_json: unknown;
  }): Promise<string> {
    const prompt = `
You are a crypto intelligence analyst.

Analyze this on-chain event and write a concise intelligence note.

Rules:
- Use 3 short bullet points.
- Do not exaggerate.
- Do not claim certainty.
- Mention what the signal may indicate.
- Include the recommended next action.

Event:
Chain: ${event.chain}
Watched wallet: ${event.watched_address}
Type: ${event.event_type}
Severity: ${event.severity}
Risk level: ${event.risk_level}
Score: ${event.score}
Confidence: ${event.confidence}
Summary: ${event.summary}
Signal reason: ${event.signal_reason ?? "N/A"}
Suggested action: ${event.suggested_action ?? "N/A"}
Metric value: ${event.metric_value}
Evidence JSON: ${JSON.stringify(event.evidence_json)}
`;

    const response = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.2,
    });

    return response.choices[0]?.message?.content ?? "";
  }
}
