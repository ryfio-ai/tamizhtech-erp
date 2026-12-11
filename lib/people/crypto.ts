import crypto from "crypto";

const PREFIX_V1 = "enc:v1:";
const PREFIX_V2 = "enc:v2:";

export function getActiveEncryptionKeyVersion(): string {
  return (process.env.PEOPLE_ENCRYPTION_KEY_VERSION || "k1").trim();
}

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret).digest();
}

function getRequiredActiveKey(): { version: string; key: Buffer } {
  const rawKey = process.env.PEOPLE_ENCRYPTION_KEY?.trim();
  if (!rawKey) {
    throw new Error(
      "PEOPLE_ENCRYPTION_KEY is not configured. Refusing to store or decrypt sensitive data."
    );
  }
  return {
    version: getActiveEncryptionKeyVersion(),
    key: deriveAesKey(rawKey),
  };
}

function resolveKeyForVersion(version: string): Buffer {
  const activeVersion = getActiveEncryptionKeyVersion();
  const activeKey = process.env.PEOPLE_ENCRYPTION_KEY?.trim();
  if (version === activeVersion && activeKey) {
    return deriveAesKey(activeKey);
  }

  // Optional rotation map: PEOPLE_ENCRYPTION_KEYS_PREVIOUS='{"k0":"old_base64_secret"}' or 'k0:secret,k1:secret'
  const prevRaw = process.env.PEOPLE_ENCRYPTION_KEYS_PREVIOUS?.trim();
  if (prevRaw) {
    try {
      if (prevRaw.startsWith("{")) {
        const map = JSON.parse(prevRaw) as Record<string, string>;
        if (map[version]) return deriveAesKey(map[version]);
      } else {
        for (const pair of prevRaw.split(",")) {
          const idx = pair.indexOf(":");
          if (idx > 0) {
            const k = pair.slice(0, idx).trim();
            const v = pair.slice(idx + 1).trim();
            if (k === version && v) return deriveAesKey(v);
          }
        }
      }
    } catch {
      throw new Error("PEOPLE_ENCRYPTION_KEYS_PREVIOUS is malformed.");
    }
  }

  if (!activeKey) {
    throw new Error(
      "PEOPLE_ENCRYPTION_KEY is not configured. Refusing to decrypt sensitive data."
    );
  }
  if (version !== activeVersion) {
    throw new Error(
      `Encryption key for version '${version}' is not configured in PEOPLE_ENCRYPTION_KEYS_PREVIOUS.`
    );
  }
  return deriveAesKey(activeKey);
}

export function encryptSensitiveText(plaintext?: string | null): string | null {
  if (!plaintext || !plaintext.trim()) return null;
  const trimmed = plaintext.trim();
  if (trimmed.startsWith(PREFIX_V2) || trimmed.startsWith(PREFIX_V1)) {
    return trimmed;
  }

  const { version, key } = getRequiredActiveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${PREFIX_V2}${version}:${iv.toString("base64")}:${tag.toString("base64")}:${encrypted.toString("base64")}`;
}

export function decryptSensitiveText(ciphertext?: string | null): string | null {
  if (!ciphertext) return null;

  if (ciphertext.startsWith(PREFIX_V2)) {
    const rest = ciphertext.slice(PREFIX_V2.length);
    const [version, ivB64, tagB64, dataB64] = rest.split(":");
    if (!version || !ivB64 || !tagB64 || !dataB64) {
      throw new Error("Corrupted encrypted text payload.");
    }
    const key = resolveKeyForVersion(version);
    try {
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(ivB64, "base64")
      );
      decipher.setAuthTag(Buffer.from(tagB64, "base64"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataB64, "base64")),
        decipher.final(),
      ]);
      return decrypted.toString("utf8");
    } catch {
      throw new Error(
        `Failed to decrypt sensitive value (keyVersion=${version}). Check PEOPLE_ENCRYPTION_KEY.`
      );
    }
  }

  if (ciphertext.startsWith(PREFIX_V1)) {
    const rest = ciphertext.slice(PREFIX_V1.length);
    const [ivB64, tagB64, dataB64] = rest.split(":");
    if (!ivB64 || !tagB64 || !dataB64) {
      throw new Error("Corrupted legacy encrypted text payload.");
    }
    const { key } = getRequiredActiveKey();
    try {
      const decipher = crypto.createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(ivB64, "base64")
      );
      decipher.setAuthTag(Buffer.from(tagB64, "base64"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataB64, "base64")),
        decipher.final(),
      ]);
      return decrypted.toString("utf8");
    } catch {
      throw new Error(
        "Failed to decrypt legacy v1 sensitive value. Check PEOPLE_ENCRYPTION_KEY."
      );
    }
  }

  throw new Error("Refusing to read unencrypted sensitive value.");
}

export function encryptSensitiveBuffer(buf: Buffer): {
  encrypted: Buffer;
  keyVersion: string;
} {
  const { version, key } = getRequiredActiveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(buf), cipher.final()]);
  const tag = cipher.getAuthTag();
  const versionBuf = Buffer.from(version, "utf8");
  if (versionBuf.length > 255) {
    throw new Error("Encryption key version exceeds 255 bytes.");
  }
  const header = Buffer.concat([
    Buffer.from("PENC2", "ascii"),
    Buffer.from([versionBuf.length]),
    versionBuf,
  ]);
  return {
    encrypted: Buffer.concat([header, iv, tag, encrypted]),
    keyVersion: version,
  };
}

export function decryptSensitiveBuffer(buf: Buffer): Buffer {
  const magic = buf.subarray(0, 5).toString("ascii");
  if (magic === "PENC2") {
    const vLen = buf[5];
    const version = buf.subarray(6, 6 + vLen).toString("utf8");
    const offset = 6 + vLen;
    const iv = buf.subarray(offset, offset + 12);
    const tag = buf.subarray(offset + 12, offset + 28);
    const encrypted = buf.subarray(offset + 28);
    const key = resolveKeyForVersion(version);
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(encrypted), decipher.final()]);
    } catch {
      throw new Error(
        `Failed to decrypt document buffer (keyVersion=${version}). Check PEOPLE_ENCRYPTION_KEY.`
      );
    }
  }

  if (magic === "PENC1") {
    const { key } = getRequiredActiveKey();
    const iv = buf.subarray(5, 17);
    const tag = buf.subarray(17, 33);
    const encrypted = buf.subarray(33);
    try {
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(encrypted), decipher.final()]);
    } catch {
      throw new Error(
        "Failed to decrypt legacy v1 document buffer. Check PEOPLE_ENCRYPTION_KEY."
      );
    }
  }

  throw new Error("Refusing to read unencrypted document buffer.");
}

/**
 * Masks Aadhaar to store strictly the last 4 digits (XXXX-XXXX-1234).
 * Never stores the full 12-digit Aadhaar number.
 */
export function maskAadhaar(
  raw?: string | null
): { masked: string | null; last4: string | null } {
  if (!raw || !raw.trim()) return { masked: null, last4: null };
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 4) {
    return { masked: `XXXX-XXXX-${digits}`, last4: digits };
  }
  if (digits.length !== 12) {
    throw new Error("Aadhaar must be 12 digits (or last 4 digits only)");
  }
  const last4 = digits.slice(-4);
  return { masked: `XXXX-XXXX-${last4}`, last4 };
}

export function maskBankAccount(accountNo?: string | null): string | null {
  if (!accountNo) return null;
  const trimmed = accountNo.trim();
  if (trimmed.length <= 4) return trimmed;
  return `${"X".repeat(Math.max(4, trimmed.length - 4))}${trimmed.slice(-4)}`;
}
