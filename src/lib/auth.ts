import crypto from "crypto";
import { cookies, headers } from "next/headers";
import { NextResponse } from "next/server";
import { eq, gt, and } from "drizzle-orm";
import { db } from "@/db";
import { advisors, sessions } from "@/db/schema";
import {
  getClientIpFromHeaders,
  getOfficeAccessConfig,
  isIpAllowedForRole,
} from "@/lib/office-access";

export const SESSION_COOKIE_NAME = "ma_crm_session";
const SESSION_DAYS = 14;

export type PublicAdvisor = {
  id: number;
  name: string;
  email: string;
  role: "admin" | "advisor" | "ops";
  title: string;
  languages: string[];
  services: string[];
  avatarColor: string;
  active: boolean;
};

function hashToken(raw: string): string {
  const secret = process.env.SESSION_SECRET || "millennium-dev-secret";
  return crypto.createHmac("sha256", secret).update(raw).digest("hex");
}

export async function createSession(advisorId: number): Promise<string> {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);

  await db.insert(sessions).values({
    advisorId,
    tokenHash,
    expiresAt,
  });

  return rawToken;
}

export async function getSessionAdvisor(): Promise<PublicAdvisor | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const rows = await db
    .select({
      id: advisors.id,
      name: advisors.name,
      email: advisors.email,
      role: advisors.role,
      title: advisors.title,
      languages: advisors.languages,
      services: advisors.services,
      avatarColor: advisors.avatarColor,
      active: advisors.active,
    })
    .from(sessions)
    .innerJoin(advisors, eq(sessions.advisorId, advisors.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, new Date()),
        eq(advisors.active, true)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export const OFFICE_IP_ERROR_MESSAGE =
  "Office network required. Please connect to the Millennium Advisory office Wi-Fi.";

export async function isAdvisorAllowedFromCurrentIp(
  role: PublicAdvisor["role"]
): Promise<boolean> {
  if (role === "admin") return true;
  const [config, hdrs] = await Promise.all([getOfficeAccessConfig(), headers()]);
  if (!config.enabled) return true;
  const clientIp = getClientIpFromHeaders(hdrs);
  return isIpAllowedForRole(role, clientIp, config);
}

export async function requireAuth(): Promise<
  { advisor: PublicAdvisor; error?: never } | { advisor?: never; error: NextResponse }
> {
  const advisor = await getSessionAdvisor();
  if (!advisor) {
    return {
      error: NextResponse.json({ error: "Authentication required." }, { status: 401 }),
    };
  }
  const allowed = await isAdvisorAllowedFromCurrentIp(advisor.role);
  if (!allowed) {
    return {
      error: NextResponse.json(
        { error: OFFICE_IP_ERROR_MESSAGE, code: "OFFICE_IP_REQUIRED" },
        { status: 403 }
      ),
    };
  }
  return { advisor };
}

export async function requireAdmin(): Promise<
  { advisor: PublicAdvisor; error?: never } | { advisor?: never; error: NextResponse }
> {
  const res = await requireAuth();
  if (res.error) return res;
  if (res.advisor.role !== "admin") {
    return {
      error: NextResponse.json({ error: "Admin access required." }, { status: 403 }),
    };
  }
  return res;
}

export async function requireOpsOrAdmin(): Promise<
  { advisor: PublicAdvisor; error?: never } | { advisor?: never; error: NextResponse }
> {
  const res = await requireAuth();
  if (res.error) return res;
  if (res.advisor.role !== "admin" && res.advisor.role !== "ops") {
    return {
      error: NextResponse.json(
        { error: "Processing or Admin access required." },
        { status: 403 }
      ),
    };
  }
  return res;
}

export async function revokeSession(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}

export async function revokeAllSessionsForAdvisor(advisorId: number): Promise<void> {
  await db.delete(sessions).where(eq(sessions.advisorId, advisorId));
}
