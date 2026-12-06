import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import {
  getClientIpFromHeaders,
  getOfficeAccessConfig,
  saveOfficeAccessConfig,
} from "@/lib/office-access";

const updateSchema = z.object({
  enabled: z.boolean(),
  allowedIps: z.array(z.string().trim().min(3).max(64)).max(20),
});

export async function GET(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  const config = await getOfficeAccessConfig();
  const currentIp = getClientIpFromHeaders(req.headers);

  return NextResponse.json({
    enabled: config.enabled,
    allowedIps: config.allowedIps,
    currentIp,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const body = await req.json();
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Provide valid IP addresses." },
        { status: 400 }
      );
    }

    const saved = await saveOfficeAccessConfig(parsed.data);
    const currentIp = getClientIpFromHeaders(req.headers);

    return NextResponse.json({
      enabled: saved.enabled,
      allowedIps: saved.allowedIps,
      currentIp,
    });
  } catch (error) {
    console.error("Save office access error:", error);
    return NextResponse.json(
      { error: "Failed to save office access settings." },
      { status: 500 }
    );
  }
}
