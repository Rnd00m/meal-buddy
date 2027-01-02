import type { Card } from "@shared/model";
import { queries } from "./client";
export function loadExamples() {
  return queries.fetchQuery({
    queryKey: ["examples"],
    queryFn: async (): Promise<Card[]> => {
      const response = await fetch("/api/v1/examples");
      if (!response.ok) throw new Error("Exemples indisponibles");
      return response.json();
    },
  });
}
