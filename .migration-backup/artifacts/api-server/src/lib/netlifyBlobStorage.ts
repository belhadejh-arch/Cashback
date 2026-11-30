import { randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import { getStore } from "@netlify/blobs";
import type { Request } from "express";
import type { PrivateMediaFile } from "./profilePhotoStorage";

// Binary function requests are base64-encoded by Netlify; keep below its limit.
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const UPLOAD_TTL_MS = 10 * 60 * 1000;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
type Grant = { uploaderUid: string; objectName: string; contentType: string; size: number; expiresAt: number };

function store() {
  // Site-wide (not deploy-specific): images survive deployments and cold starts.
  return getStore({ name: "cashback-private-media", consistency: "strong" });
}

function validObjectName(name: string): boolean {
  return !!name && !name.startsWith("/") && !name.includes("\\") &&
    !name.split("/").some((part) => !part || part === "." || part === "..");
}

function matchesImage(buffer: Buffer, type: string): boolean {
  if (type === "image/jpeg") return buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255;
  if (type === "image/png") return buffer.length >= 8 &&
    buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return type === "image/webp" && buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
}

export async function createNetlifyBlobUploadUrl(
  uploaderUid: string, objectName: string, contentType: string, size: number,
): Promise<string> {
  if (!uploaderUid || !validObjectName(objectName) || !IMAGE_TYPES.has(contentType) ||
      !Number.isInteger(size) || size < 1 || size > MAX_IMAGE_BYTES) {
    throw new Error("Invalid Netlify image upload");
  }
  const token = randomBytes(32).toString("base64url");
  const grant: Grant = { uploaderUid, objectName, contentType, size, expiresAt: Date.now() + UPLOAD_TTL_MS };
  await store().setJSON(`grants/${token}`, grant, { onlyIfNew: true });
  return `/api/cashback/storage/uploads/${token}`;
}

export async function receiveNetlifyBlobUpload(
  token: string, uploaderUid: string, contentType: string, request: Request,
): Promise<{ ok: true } | { ok: false; status: number; error: string } | null> {
  if (process.env.APP_STORAGE_DRIVER !== "netlify-blobs") return null;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { ok: false, status: 404, error: "UPLOAD_NOT_FOUND" };
  const blobs = store();
  const grant = await blobs.get(`grants/${token}`, { type: "json" }) as Grant | null;
  if (!grant) return { ok: false, status: 404, error: "UPLOAD_NOT_FOUND" };
  if (grant.expiresAt <= Date.now()) {
    await blobs.delete(`grants/${token}`);
    return { ok: false, status: 410, error: "UPLOAD_EXPIRED" };
  }
  if (grant.uploaderUid !== uploaderUid) return { ok: false, status: 403, error: "UPLOAD_FORBIDDEN" };
  if (grant.contentType !== contentType) return { ok: false, status: 400, error: "INVALID_IMAGE" };
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    length += buffer.length;
    if (length > grant.size || length > MAX_IMAGE_BYTES) {
      return { ok: false, status: 413, error: "IMAGE_TOO_LARGE" };
    }
    chunks.push(buffer);
  }
  const image = Buffer.concat(chunks, length);
  if (length !== grant.size || !matchesImage(image, contentType)) {
    return { ok: false, status: 400, error: "INVALID_IMAGE" };
  }
  // Conditional writes prevent reuse even across concurrent function instances.
  const result = await blobs.set(`objects/${grant.objectName}`, new Uint8Array(image).buffer, {
    metadata: { contentType, size: length, ownerUid: uploaderUid }, onlyIfNew: true,
  });
  if (!result.modified) return { ok: false, status: 409, error: "UPLOAD_ALREADY_USED" };
  await blobs.delete(`grants/${token}`);
  return { ok: true };
}

export async function getNetlifyBlobObjectFile(objectPath: string): Promise<PrivateMediaFile> {
  const objectName = objectPath.replace(/^\/objects\//, "");
  if (!objectPath.startsWith("/objects/") || !validObjectName(objectName)) throw new Error("Invalid object path");
  const result = await store().getWithMetadata(`objects/${objectName}`, { type: "arrayBuffer" });
  if (!result) throw new Error("Stored image not found");
  const image = Buffer.from(result.data);
  return {
    async getMetadata() { return [{ contentType: result.metadata.contentType, size: image.length }]; },
    async download() { return [image]; },
    createReadStream() { return Readable.from(image); },
  };
}
