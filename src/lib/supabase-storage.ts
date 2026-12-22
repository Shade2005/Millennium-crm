import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import { processingDocuments } from "@/db/schema";

export const PROCESSING_DOCS_BUCKET = "processing-docs";
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB per file
export const SUPABASE_FREE_STORAGE_BYTES = 1024 * 1024 * 1024; // 1 GB free tier

let cachedClient: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient {
  if (cachedClient) return cachedClient;
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SECRET_KEY must be set to use Supabase Storage."
    );
  }
  cachedClient = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedClient;
}

export async function uploadProcessingFile(params: {
  contactId: number;
  originalName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ filePath: string; fileSizeBytes: number }> {
  if (params.buffer.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error("File exceeds the 10 MB per-file upload limit.");
  }
  const safeName = params.originalName
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 120) || "document";
  const filePath = `contact-${params.contactId}/${Date.now()}-${safeName}`;

  const sb = getSupabaseAdmin();
  const { error } = await sb.storage
    .from(PROCESSING_DOCS_BUCKET)
    .upload(filePath, params.buffer, {
      contentType: params.contentType || "application/octet-stream",
      upsert: false,
    });

  if (error) {
    throw new Error(`Storage upload failed: ${error.message}`);
  }

  return { filePath, fileSizeBytes: params.buffer.byteLength };
}

export async function getSignedProcessingFileUrl(
  filePath: string,
  expiresInSeconds = 3600
): Promise<string> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb.storage
    .from(PROCESSING_DOCS_BUCKET)
    .createSignedUrl(filePath, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(`Could not generate download link: ${error?.message || "unknown error"}`);
  }
  return data.signedUrl;
}

export async function deleteProcessingFile(filePath: string): Promise<void> {
  if (!filePath) return;
  const sb = getSupabaseAdmin();
  const { error } = await sb.storage
    .from(PROCESSING_DOCS_BUCKET)
    .remove([filePath]);
  if (error) {
    console.warn("Supabase storage delete warning:", error.message);
  }
}

export async function getProcessingStorageUsage(): Promise<{
  usedBytes: number;
  limitBytes: number;
  usedPct: number;
  fileCount: number;
}> {
  const [row] = await db
    .select({
      usedBytes: sql<number>`coalesce(sum(${processingDocuments.fileSizeBytes}), 0)::int`,
      fileCount: sql<number>`count(*) FILTER (WHERE ${processingDocuments.filePath} <> '')::int`,
    })
    .from(processingDocuments);

  const usedBytes = row?.usedBytes ?? 0;
  const fileCount = row?.fileCount ?? 0;
  const usedPct = Math.min(
    100,
    Math.round((usedBytes / SUPABASE_FREE_STORAGE_BYTES) * 1000) / 10
  );

  return {
    usedBytes,
    limitBytes: SUPABASE_FREE_STORAGE_BYTES,
    usedPct,
    fileCount,
  };
}
