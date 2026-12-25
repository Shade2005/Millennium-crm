import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  advisors,
  processingActivities,
  processingContacts,
  processingDocuments,
} from "@/db/schema";
import { requireOpsOrAdmin } from "@/lib/auth";
import {
  deleteProcessingFile,
  getProcessingStorageUsage,
  getSignedProcessingFileUrl,
  MAX_UPLOAD_BYTES,
  uploadProcessingFile,
} from "@/lib/supabase-storage";

const DOC_STATUS_ENUM = z.enum([
  "PENDING",
  "REQUESTED",
  "RECEIVED",
  "VERIFIED",
  "REJECTED",
]);

const patchDocSchema = z.object({
  documentId: z.number().int().positive(),
  label: z.string().trim().min(1).max(160).optional(),
  status: DOC_STATUS_ENUM.optional(),
  expiryDate: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const downloadId = Number(sp.get("downloadId") || 0);

  // Generate 1-hour signed download/preview URL for a specific uploaded file
  if (downloadId > 0) {
    const [doc] = await db
      .select({
        id: processingDocuments.id,
        filePath: processingDocuments.filePath,
        fileName: processingDocuments.fileName,
        ownerAdvisorId: processingContacts.ownerAdvisorId,
      })
      .from(processingDocuments)
      .innerJoin(
        processingContacts,
        eq(processingDocuments.contactId, processingContacts.id)
      )
      .where(eq(processingDocuments.id, downloadId))
      .limit(1);

    if (!doc || !doc.filePath) {
      return NextResponse.json({ error: "No uploaded file found." }, { status: 404 });
    }
    if (auth.advisor.role === "ops" && doc.ownerAdvisorId !== auth.advisor.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
    try {
      const url = await getSignedProcessingFileUrl(doc.filePath, 3600);
      return NextResponse.json({ url, fileName: doc.fileName });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Failed to create download link." },
        { status: 500 }
      );
    }
  }

  const contactId = Number(sp.get("contactId") || 0);
  const ownerParam = sp.get("ownerAdvisorId");

  const docConditions = [];
  if (contactId > 0) {
    docConditions.push(eq(processingDocuments.contactId, contactId));
  }
  if (auth.advisor.role === "ops") {
    docConditions.push(eq(processingContacts.ownerAdvisorId, auth.advisor.id));
  } else if (ownerParam && ownerParam !== "ALL") {
    const ownerId = Number(ownerParam);
    if (Number.isInteger(ownerId) && ownerId > 0) {
      docConditions.push(eq(processingContacts.ownerAdvisorId, ownerId));
    }
  }

  const [docs, storage] = await Promise.all([
    db
      .select({
        id: processingDocuments.id,
        contactId: processingDocuments.contactId,
        contactName: processingContacts.fullName,
        contactEmail: processingContacts.email,
        label: processingDocuments.label,
        status: processingDocuments.status,
        expiryDate: processingDocuments.expiryDate,
        fileName: processingDocuments.fileName,
        filePath: processingDocuments.filePath,
        fileSizeBytes: processingDocuments.fileSizeBytes,
        mimeType: processingDocuments.mimeType,
        uploadedByAdvisorId: processingDocuments.uploadedByAdvisorId,
        uploadedByName: advisors.name,
        createdAt: processingDocuments.createdAt,
        updatedAt: processingDocuments.updatedAt,
      })
      .from(processingDocuments)
      .innerJoin(
        processingContacts,
        eq(processingDocuments.contactId, processingContacts.id)
      )
      .leftJoin(advisors, eq(processingDocuments.uploadedByAdvisorId, advisors.id))
      .where(docConditions.length > 0 ? and(...docConditions) : undefined)
      .orderBy(desc(processingDocuments.updatedAt))
      .limit(300),
    getProcessingStorageUsage(),
  ]);

  return NextResponse.json({ documents: docs, storage });
}

export async function POST(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const contentType = req.headers.get("content-type") || "";

  let contactId = 0;
  let label = "";
  let status: "PENDING" | "REQUESTED" | "RECEIVED" | "VERIFIED" | "REJECTED" = "PENDING";
  let expiryDate: string | null = null;
  let fileName = "";
  let filePath = "";
  let fileSizeBytes = 0;
  let mimeType = "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    contactId = Number(formData.get("contactId") || 0);
    label = String(formData.get("label") || "").trim();
    const rawStatus = String(formData.get("status") || "RECEIVED").trim().toUpperCase();
    const parsedStatus = DOC_STATUS_ENUM.safeParse(rawStatus);
    status = parsedStatus.success ? parsedStatus.data : "RECEIVED";
    expiryDate = String(formData.get("expiryDate") || "").trim() || null;

    const file = formData.get("file");
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_UPLOAD_BYTES) {
        return NextResponse.json(
          { error: "File exceeds the 10 MB per-file upload limit." },
          { status: 400 }
        );
      }
      if (!contactId) {
        return NextResponse.json({ error: "Contact ID is required." }, { status: 400 });
      }
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      try {
        const uploaded = await uploadProcessingFile({
          contactId,
          originalName: file.name,
          buffer,
          contentType: file.type || "application/octet-stream",
        });
        fileName = file.name;
        filePath = uploaded.filePath;
        fileSizeBytes = uploaded.fileSizeBytes;
        mimeType = file.type || "application/octet-stream";
        if (!label) label = file.name.replace(/\.[^.]+$/, "");
      } catch (err) {
        return NextResponse.json(
          { error: err instanceof Error ? err.message : "Upload failed." },
          { status: 500 }
        );
      }
    }
  } else {
    const body = await req.json();
    contactId = Number(body.contactId || 0);
    label = String(body.label || "").trim();
    const parsedStatus = DOC_STATUS_ENUM.safeParse(body.status || "PENDING");
    status = parsedStatus.success ? parsedStatus.data : "PENDING";
    expiryDate = body.expiryDate ? String(body.expiryDate).trim() : null;
  }

  if (!contactId || !label) {
    return NextResponse.json(
      { error: "Contact and document label are required." },
      { status: 400 }
    );
  }

  if (auth.advisor.role === "ops") {
    const [contact] = await db
      .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
      .from(processingContacts)
      .where(eq(processingContacts.id, contactId))
      .limit(1);
    if (!contact || contact.ownerAdvisorId !== auth.advisor.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
  }

  const [created] = await db
    .insert(processingDocuments)
    .values({
      contactId,
      label,
      status,
      expiryDate,
      fileName,
      filePath,
      fileSizeBytes,
      mimeType,
      uploadedByAdvisorId: auth.advisor.id,
    })
    .returning();

  await db.insert(processingActivities).values({
    contactId,
    advisorId: auth.advisor.id,
    type: "DOCUMENT",
    subject: label,
    body: fileName
      ? `Uploaded "${label}" (${fileName}).`
      : `Added document checklist item "${label}" (${status.toLowerCase()}).`,
  });

  const storage = await getProcessingStorageUsage();
  return NextResponse.json({ document: created, storage }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const contentType = req.headers.get("content-type") || "";

  // Support multipart/form-data for uploading or replacing a file on an existing document row
  if (contentType.includes("multipart/form-data")) {
    const formData = await req.formData();
    const documentId = Number(formData.get("documentId") || 0);
    const file = formData.get("file");

    if (!documentId || !(file instanceof File) || file.size <= 0) {
      return NextResponse.json(
        { error: "Valid documentId and file are required." },
        { status: 400 }
      );
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        { error: "File exceeds the 10 MB per-file upload limit." },
        { status: 400 }
      );
    }

    const [existing] = await db
      .select()
      .from(processingDocuments)
      .where(eq(processingDocuments.id, documentId))
      .limit(1);
    if (!existing) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    if (auth.advisor.role === "ops") {
      const [contact] = await db
        .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
        .from(processingContacts)
        .where(eq(processingContacts.id, existing.contactId))
        .limit(1);
      if (!contact || contact.ownerAdvisorId !== auth.advisor.id) {
        return NextResponse.json({ error: "Access denied" }, { status: 403 });
      }
    }

    try {
      const arrayBuf = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      const uploaded = await uploadProcessingFile({
        contactId: existing.contactId,
        originalName: file.name,
        buffer,
        contentType: file.type || "application/octet-stream",
      });

      // Remove old file from storage if replacing
      if (existing.filePath) {
        await deleteProcessingFile(existing.filePath);
      }

      const [updated] = await db
        .update(processingDocuments)
        .set({
          fileName: file.name,
          filePath: uploaded.filePath,
          fileSizeBytes: uploaded.fileSizeBytes,
          mimeType: file.type || "application/octet-stream",
          status:
            existing.status === "PENDING" || existing.status === "REQUESTED"
              ? "RECEIVED"
              : existing.status,
          uploadedByAdvisorId: auth.advisor.id,
          updatedAt: new Date(),
        })
        .where(eq(processingDocuments.id, documentId))
        .returning();

      await db.insert(processingActivities).values({
        contactId: existing.contactId,
        advisorId: auth.advisor.id,
        type: "DOCUMENT",
        subject: existing.label,
        body: existing.filePath
          ? `Replaced file for "${existing.label}" with ${file.name}.`
          : `Uploaded file ${file.name} for "${existing.label}".`,
      });

      const storage = await getProcessingStorageUsage();
      return NextResponse.json({ document: updated, storage });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "File replace failed." },
        { status: 500 }
      );
    }
  }

  const body = await req.json();
  const parsed = patchDocSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid document update." }, { status: 400 });
  }

  const updates: Record<string, unknown> = { updatedAt: new Date() };
  if (parsed.data.label !== undefined) updates.label = parsed.data.label;
  if (parsed.data.status !== undefined) updates.status = parsed.data.status;
  if (parsed.data.expiryDate !== undefined) updates.expiryDate = parsed.data.expiryDate || null;

  if (auth.advisor.role === "ops") {
    const [existingDoc] = await db
      .select({ contactId: processingDocuments.contactId })
      .from(processingDocuments)
      .where(eq(processingDocuments.id, parsed.data.documentId))
      .limit(1);
    if (!existingDoc) {
      return NextResponse.json({ error: "Document not found." }, { status: 404 });
    }
    const [contact] = await db
      .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
      .from(processingContacts)
      .where(eq(processingContacts.id, existingDoc.contactId))
      .limit(1);
    if (!contact || contact.ownerAdvisorId !== auth.advisor.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
  }

  const [updated] = await db
    .update(processingDocuments)
    .set(updates)
    .where(eq(processingDocuments.id, parsed.data.documentId))
    .returning();

  if (!updated) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }

  if (parsed.data.status) {
    const labelStr =
      parsed.data.status === "REJECTED"
        ? "re-upload needed"
        : parsed.data.status.toLowerCase();
    await db.insert(processingActivities).values({
      contactId: updated.contactId,
      advisorId: auth.advisor.id,
      type: "DOCUMENT",
      subject: updated.label,
      body: `"${updated.label}" marked as ${labelStr}.`,
    });
  }

  return NextResponse.json({ document: updated });
}

export async function DELETE(req: NextRequest) {
  const auth = await requireOpsOrAdmin();
  if (auth.error) return auth.error;

  const sp = req.nextUrl.searchParams;
  const documentId = Number(sp.get("documentId") || 0);
  const fileOnly = sp.get("fileOnly") === "1";

  if (!documentId) {
    return NextResponse.json({ error: "documentId is required." }, { status: 400 });
  }

  const [existing] = await db
    .select()
    .from(processingDocuments)
    .where(eq(processingDocuments.id, documentId))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Document not found." }, { status: 404 });
  }
  if (auth.advisor.role === "ops") {
    const [contact] = await db
      .select({ ownerAdvisorId: processingContacts.ownerAdvisorId })
      .from(processingContacts)
      .where(eq(processingContacts.id, existing.contactId))
      .limit(1);
    if (!contact || contact.ownerAdvisorId !== auth.advisor.id) {
      return NextResponse.json({ error: "Access denied" }, { status: 403 });
    }
  }

  if (existing.filePath) {
    await deleteProcessingFile(existing.filePath);
  }

  if (fileOnly) {
    await db
      .update(processingDocuments)
      .set({
        fileName: "",
        filePath: "",
        fileSizeBytes: 0,
        mimeType: "",
        updatedAt: new Date(),
      })
      .where(eq(processingDocuments.id, documentId));
  } else {
    await db
      .delete(processingDocuments)
      .where(eq(processingDocuments.id, documentId));
  }

  const storage = await getProcessingStorageUsage();
  return NextResponse.json({ ok: true, storage });
}
