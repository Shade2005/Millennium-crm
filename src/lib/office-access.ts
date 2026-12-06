import { eq } from "drizzle-orm";
import { db } from "@/db";
import { crmSettings } from "@/db/schema";

export interface OfficeAccessConfig {
  enabled: boolean;
  allowedIps: string[];
}

const OFFICE_ACCESS_KEY = "office_access";
const DEFAULT_CONFIG: OfficeAccessConfig = {
  enabled: false,
  allowedIps: [],
};

let cachedConfig: OfficeAccessConfig | null = null;
let cachedAt = 0;
const CACHE_TTL_MS = 10_000;

export function invalidateOfficeAccessCache() {
  cachedConfig = null;
  cachedAt = 0;
}

export function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return "";
  let ip = raw.trim();
  // Handle IPv4-mapped IPv6 addresses like ::ffff:192.0.2.1
  if (ip.toLowerCase().startsWith("::ffff:")) {
    ip = ip.slice(7);
  }
  return ip;
}

export function getClientIpFromHeaders(headersList: {
  get(name: string): string | null;
}): string {
  const forwarded = headersList.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0];
    const normalized = normalizeIp(first);
    if (normalized) return normalized;
  }

  const vercelIp = headersList.get("x-vercel-forwarded-for");
  if (vercelIp) {
    const first = vercelIp.split(",")[0];
    const normalized = normalizeIp(first);
    if (normalized) return normalized;
  }

  const realIp = headersList.get("x-real-ip");
  if (realIp) {
    const normalized = normalizeIp(realIp);
    if (normalized) return normalized;
  }

  return "";
}

export async function getOfficeAccessConfig(): Promise<OfficeAccessConfig> {
  if (cachedConfig && Date.now() - cachedAt < CACHE_TTL_MS) {
    return cachedConfig;
  }

  try {
    const [row] = await db
      .select()
      .from(crmSettings)
      .where(eq(crmSettings.key, OFFICE_ACCESS_KEY))
      .limit(1);

    if (!row || !row.value) {
      cachedConfig = DEFAULT_CONFIG;
      cachedAt = Date.now();
      return cachedConfig;
    }

    const val = row.value as Partial<OfficeAccessConfig>;
    const config: OfficeAccessConfig = {
      enabled: Boolean(val.enabled),
      allowedIps: Array.isArray(val.allowedIps)
        ? val.allowedIps
            .map((ip) => normalizeIp(String(ip)))
            .filter(Boolean)
        : [],
    };
    cachedConfig = config;
    cachedAt = Date.now();
    return config;
  } catch {
    return DEFAULT_CONFIG;
  }
}

export async function saveOfficeAccessConfig(
  config: OfficeAccessConfig
): Promise<OfficeAccessConfig> {
  const clean: OfficeAccessConfig = {
    enabled: Boolean(config.enabled),
    allowedIps: Array.from(
      new Set(config.allowedIps.map((ip) => normalizeIp(ip)).filter(Boolean))
    ),
  };

  await db
    .insert(crmSettings)
    .values({
      key: OFFICE_ACCESS_KEY,
      value: clean as unknown as Record<string, unknown>,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: crmSettings.key,
      set: {
        value: clean as unknown as Record<string, unknown>,
        updatedAt: new Date(),
      },
    });

  cachedConfig = clean;
  cachedAt = Date.now();
  return clean;
}

export function isIpAllowedForRole(
  role: "admin" | "advisor" | "ops",
  clientIp: string,
  config: OfficeAccessConfig
): boolean {
  if (!config.enabled) return true;
  if (role === "admin") return true;

  const normalized = normalizeIp(clientIp);
  if (
    process.env.NODE_ENV !== "production" &&
    (normalized === "127.0.0.1" || normalized === "::1")
  ) {
    return true;
  }

  if (!normalized || config.allowedIps.length === 0) {
    return false;
  }

  const target = normalized.toLowerCase();
  return config.allowedIps.some((allowed) => allowed.toLowerCase() === target);
}
