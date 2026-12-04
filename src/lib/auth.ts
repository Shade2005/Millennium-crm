import crypto from "crypto";
import { cookies } from "next/headers";
import { eq, gt, and } from "drizzle-orm";
import { db } from "@/db";
import { advisors, sessions } from "@/db/schema";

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

  if (rawToken) {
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
      })
      .from(sessions)
      .innerJoin(advisors, eq(sessions.advisorId, advisors.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
      .limit(1);

    if (rows[0]) return rows[0];
  }

  // Fallback for initial demo workspace view: default to Kusum Sharma (Admin)
  // while still supporting explicit sign-in / user switching via /login or sidebar.
  const [defaultAdmin] = await db
    .select({
      id: advisors.id,
      name: advisors.name,
      email: advisors.email,
      role: advisors.role,
      title: advisors.title,
      languages: advisors.languages,
      services: advisors.services,
      avatarColor: advisors.avatarColor,
    })
    .from(advisors)
    .where(eq(advisors.active, true))
    .orderBy(advisors.id)
    .limit(1);

  return defaultAdmin ?? null;
}

export async function revokeSession(rawToken: string): Promise<void> {
  const tokenHash = hashToken(rawToken);
  await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
}
