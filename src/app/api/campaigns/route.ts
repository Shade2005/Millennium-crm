import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { campaigns, leads } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";
import { isRetainerOrLater } from "@/lib/domain";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;
  const [allCampaigns, allLeads] = await Promise.all([
    db.select().from(campaigns).orderBy(desc(campaigns.spendAed), campaigns.id),
    db
      .select({
        campaignId: leads.campaignId,
        campaignName: leads.campaignName,
        service: leads.service,
        stage: leads.stage,
        retainerPaidAed: leads.retainerPaidAed,
      })
      .from(leads),
  ]);

  const enriched = allCampaigns.map((camp) => {
    const matchedLeads = allLeads.filter(
      (l) => l.campaignId === camp.id || l.campaignName === camp.name
    );
    const crmLeadCount = matchedLeads.length;
    const paidCases = matchedLeads.filter(
      (l) => l.retainerPaidAed > 0 || isRetainerOrLater(l.service, l.stage)
    );
    const revenueAed = matchedLeads.reduce(
      (sum, l) => sum + (l.retainerPaidAed || 0),
      0
    );
    const effectiveLeads = Math.max(camp.resultsCount, crmLeadCount);
    const cplAed =
      effectiveLeads > 0 && camp.spendAed > 0
        ? Number((camp.spendAed / effectiveLeads).toFixed(2))
        : 0;
    const roas =
      camp.spendAed > 0 ? Number((revenueAed / camp.spendAed).toFixed(1)) : 0;

    return {
      ...camp,
      crmLeadCount,
      paidRetainers: paidCases.length,
      revenueAed,
      cplAed,
      roas,
    };
  });

  const totalSpendAed = enriched.reduce((s, c) => s + c.spendAed, 0);
  const totalMetaResults = enriched.reduce((s, c) => s + c.resultsCount, 0);
  const totalRevenueAed = enriched.reduce((s, c) => s + c.revenueAed, 0);
  const totalPaidRetainers = enriched.reduce((s, c) => s + c.paidRetainers, 0);

  return NextResponse.json({
    campaigns: enriched,
    summary: {
      totalSpendAed: Number(totalSpendAed.toFixed(2)),
      totalMetaResults,
      totalCrmLeads: allLeads.length,
      totalPaidRetainers,
      totalRevenueAed,
      blendedRoas:
        totalSpendAed > 0
          ? Number((totalRevenueAed / totalSpendAed).toFixed(1))
          : 0,
      avgCplAed:
        totalMetaResults > 0
          ? Number((totalSpendAed / totalMetaResults).toFixed(2))
          : 0,
    },
  });
}
