import fs from "fs/promises";
import path from "path";
import crypto from "crypto";
import { put, del } from "@vercel/blob";
import { getMongoDb } from "@/lib/mongodb";
import { PEOPLE_COLLECTIONS } from "@/lib/people/config";
import { decryptSensitiveBuffer, encryptSensitiveBuffer } from "@/lib/people/crypto";

export const MAX_PEOPLE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_PEOPLE_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "image/jpeg",
  "image/png",
]);

export const ALLOWED_PEOPLE_EXTENSIONS = new Set([
  ".pdf",
  ".doc",
  ".docx",
  ".jpg",
  ".jpeg",
  ".png",
]);

export function getLocalPeopleUploadDir(): string {
  const override = process.env.PEOPLE_LOCAL_UPLOAD_DIR?.trim();
  return override
    ? path.resolve(override)
    : path.join(process.cwd(), "private_uploads", "people");
}

export interface StoredPeopleDocument {
  storageKey: string;
  fileName: string;
  mimeType: string;
  size: number;
  checksum: string;
  category: string;
  encrypted: boolean;
  keyVersion?: string;
  createdAt: string;
}

export function validatePeopleUploadFile(
  fileName: string,
  mimeType: string,
  size: number
): void {
  if (size <= 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (size > MAX_PEOPLE_UPLOAD_BYTES) {
    throw new Error("File exceeds maximum allowed size of 5 MB.");
  }

  const ext = path.extname(fileName || "").toLowerCase();
  if (!ALLOWED_PEOPLE_EXTENSIONS.has(ext)) {
    throw new Error("Invalid file extension. Allowed: PDF, DOC, DOCX, JPG, PNG.");
  }

  if (mimeType && !ALLOWED_PEOPLE_MIME_TYPES.has(mimeType.toLowerCase())) {
    throw new Error("Invalid file MIME type. Allowed: PDF, DOC, DOCX, JPG, PNG.");
  }
}

export async function saveEncryptedPeopleDocument(params: {
  buffer: Buffer;
  originalName: string;
  mimeType: string;
  category: string;
  uploadedBy?: string;
}): Promise<StoredPeopleDocument> {
  validatePeopleUploadFile(
    params.originalName,
    params.mimeType,
    params.buffer.length
  );

  const safeName = path
    .basename(params.originalName)
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  const ext = path.extname(safeName).toLowerCase();
  const storageKey = `ppl_${Date.now()}_${crypto.randomBytes(12).toString("hex")}${ext}.enc`;
  const checksum = crypto.createHash("sha256").update(params.buffer).digest("hex");
  const { encrypted: encryptedBuffer, keyVersion } = encryptSensitiveBuffer(
    params.buffer
  );

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  let storageLocation: "vercel_blob" | "local" = "local";

  if (blobToken) {
    try {
      await put(`people/${storageKey}`, encryptedBuffer, {
        access: "private",
        contentType: "application/octet-stream",
        token: blobToken,
      });
      storageLocation = "vercel_blob";
    } catch (err) {
      console.warn("[PeopleStorage] Blob upload failed, falling back to local:", err);
      const localDir = getLocalPeopleUploadDir();
      await fs.mkdir(localDir, { recursive: true });
      await fs.writeFile(path.join(localDir, storageKey), encryptedBuffer);
    }
  } else {
    const localDir = getLocalPeopleUploadDir();
    await fs.mkdir(localDir, { recursive: true });
    await fs.writeFile(path.join(localDir, storageKey), encryptedBuffer);
  }

  const doc: StoredPeopleDocument & {
    storageLocation: string;
    uploadedBy?: string;
  } = {
    storageKey,
    fileName: safeName,
    mimeType: params.mimeType,
    size: params.buffer.length,
    checksum,
    category: params.category,
    encrypted: true,
    keyVersion,
    storageLocation,
    uploadedBy: params.uploadedBy || "system",
    createdAt: new Date().toISOString(),
  };

  const db = await getMongoDb();
  await db.collection(PEOPLE_COLLECTIONS.UPLOADS_META).insertOne(doc);

  return doc;
}

export async function readEncryptedPeopleDocument(
  storageKey: string
): Promise<{ buffer: Buffer; meta: StoredPeopleDocument } | null> {
  if (!storageKey || !/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    return null;
  }

  const db = await getMongoDb();
  const meta = (await db
    .collection(PEOPLE_COLLECTIONS.UPLOADS_META)
    .findOne({ storageKey })) as any;

  if (!meta) return null;

  let rawBuffer: Buffer | null = null;
  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;

  if (meta.storageLocation === "vercel_blob" && blobToken) {
    try {
      const { get } = await import("@vercel/blob");
      const res = await get(`people/${storageKey}`, {
        access: "private",
        token: blobToken,
      });
      if (res?.stream) {
        const reader = res.stream.getReader();
        const chunks: Uint8Array[] = [];
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) chunks.push(value);
        }
        rawBuffer = Buffer.concat(chunks);
      }
    } catch (err) {
      console.warn("[PeopleStorage] Blob read failed, checking local fallback:", err);
    }
  }

  if (!rawBuffer) {
    try {
      rawBuffer = await fs.readFile(path.join(getLocalPeopleUploadDir(), storageKey));
    } catch {
      return null;
    }
  }

  return {
    buffer: decryptSensitiveBuffer(rawBuffer),
    meta,
  };
}

export async function deleteEncryptedPeopleDocument(
  storageKey?: string | null
): Promise<boolean> {
  if (!storageKey || !/^[a-zA-Z0-9._-]+$/.test(storageKey)) {
    return false;
  }

  const db = await getMongoDb();
  const meta = (await db
    .collection(PEOPLE_COLLECTIONS.UPLOADS_META)
    .findOne({ storageKey })) as any;

  const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
  if (meta?.storageLocation === "vercel_blob" && blobToken) {
    try {
      await del(`people/${storageKey}`, { token: blobToken });
    } catch (err) {
      console.warn("[PeopleStorage] Blob delete warning:", err);
    }
  }

  try {
    await fs.unlink(path.join(getLocalPeopleUploadDir(), storageKey));
  } catch {
    // Ignore if local file doesn't exist
  }

  await db.collection(PEOPLE_COLLECTIONS.UPLOADS_META).deleteOne({ storageKey });
  return true;
}
