/** Rule-based written analysis per district (built by pipeline/districtpulse/insights.py). */
import insightsRaw from "@/public/data/insights.json";

export interface Insight {
  rule: string;
  text: string;
  source: string;
}

interface InsightsFile {
  generated: string;
  districts: Record<string, Insight[]>;
}

export const insights = insightsRaw as unknown as InsightsFile;

export function insightsFor(id: string): Insight[] {
  return insights.districts[id] ?? [];
}
