import { and, desc, eq, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { advisors, leads, routingRules } from "@/db/schema";
import { getAwayAdvisorIds } from "@/lib/advisor-availability";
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
  const [rawRules, activeAdvisors, awayIds] = await Promise.all([
    db
      .select()
      .from(routingRules)
      .where(eq(routingRules.active, true))
      .orderBy(desc(routingRules.priority), routingRules.id),
    db.select().from(advisors).where(eq(advisors.active, true)),
    getAwayAdvisorIds(),
  ]);

  const presentAdvisorIds = new Set(
    activeAdvisors
      .filter((a) => a.role === "advisor" && !awayIds.has(a.id))
      .map((a) => a.id)
  );
  const rules = rawRules.filter((r) => presentAdvisorIds.has(r.advisorId));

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

  // Fallback: least-loaded active & present advisor who handles this service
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

  const salesOnly = activeAdvisors.filter(
    (a) => a.role !== "admin" && !awayIds.has(a.id)
  );
  if (salesOnly.length === 0) return null;

  const byService = salesOnly.filter((a) => a.services.includes(service));
  const servicePool = byService.length > 0 ? byService : salesOnly;

  const speaksLeadLang = (a: (typeof salesOnly)[number]) =>
    Boolean(normalizedLang) &&
    a.languages.some((l) => l.trim().toLowerCase() === normalizedLang);

  const langAndServicePool = servicePool.filter(speaksLeadLang);
  const langOnlyPool = salesOnly.filter(speaksLeadLang);
  const pool =
    langAndServicePool.length > 0
      ? langAndServicePool
      : langOnlyPool.length > 0
      ? langOnlyPool
      : servicePool;

  pool.sort(
    (a, b) => (countMap.get(a.id) ?? 0) - (countMap.get(b.id) ?? 0) || a.id - b.id
  );
  return pool[0].id;
}
