import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { advisors, leads, routingRules } from "@/db/schema";
import type { ServiceKey } from "@/lib/domain";

/**
 * Assigns an advisor using active routing rules in specificity order:
 * 1. Exact (service, language)
 * 2. (ANY, language)
 * 3. (service, ANY)
 * 4. (ANY, ANY)
 * 5. Fallback: active advisor supporting the service with the fewest open leads.
 */
export async function assignAdvisorForLead(
  service: ServiceKey,
  language: string
): Promise<number | null> {
  const rules = await db
    .select()
    .from(routingRules)
    .where(eq(routingRules.active, true))
    .orderBy(desc(routingRules.priority), routingRules.id);

  const normalizedLang = language.trim().toLowerCase();

  const exact = rules.find(
    (r) =>
      r.service === service &&
      r.language.toLowerCase() === normalizedLang
  );
  if (exact) return exact.advisorId;

  const langOnly = rules.find(
    (r) =>
      r.service === "ANY" &&
      r.language.toLowerCase() === normalizedLang
  );
  if (langOnly) return langOnly.advisorId;

  const serviceOnly = rules.find(
    (r) => r.service === service && r.language === "ANY"
  );
  if (serviceOnly) return serviceOnly.advisorId;

  const catchAll = rules.find(
    (r) => r.service === "ANY" && r.language === "ANY"
  );
  if (catchAll) return catchAll.advisorId;

  // Fallback: least-loaded active advisor who handles this service
  const activeAdvisors = await db
    .select()
    .from(advisors)
    .where(eq(advisors.active, true));

  const openCounts = await db
    .select({
      advisorId: leads.assignedAdvisorId,
      count: sql<number>`count(*)::int`,
    })
    .from(leads)
    .where(ne(leads.stage, "Lost"))
    .groupBy(leads.assignedAdvisorId);

  const countMap = new Map<number, number>();
  for (const row of openCounts) {
    if (row.advisorId) countMap.set(row.advisorId, row.count);
  }

  const salesOnly = activeAdvisors.filter((a) => a.role !== "admin");
  const eligible = salesOnly.filter((a) => a.services.includes(service));
  const pool = eligible.length > 0 ? eligible : salesOnly;
  if (pool.length === 0) return null;

  pool.sort((a, b) => (countMap.get(a.id) ?? 0) - (countMap.get(b.id) ?? 0));
  return pool[0].id;
}
