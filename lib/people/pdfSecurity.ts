import crypto from "crypto";
import fs from "fs";

/**
 * Pure TypeScript RC4 implementation (Node 20/24 removes RC4 from OpenSSL default provider).
 */
function rc4Transform(key: Buffer, data: Buffer): Buffer {
  const s = new Uint8Array(256);
  for (let i = 0; i < 256; i++) s[i] = i;
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 0xff;
    const tmp = s[i];
    s[i] = s[j];
    s[j] = tmp;
  }
  const out = Buffer.allocUnsafe(data.length);
  let x = 0;
  let y = 0;
  for (let k = 0; k < data.length; k++) {
    x = (x + 1) & 0xff;
    y = (y + s[x]) & 0xff;
    const tmp = s[x];
    s[x] = s[y];
    s[y] = tmp;
    out[k] = data[k] ^ s[(s[x] + s[y]) & 0xff];
  }
  return out;
}

function md5(buf: Buffer): Buffer {
  return crypto.createHash("md5").update(buf).digest();
}

const PDF_PADDING = Buffer.from([
  0x28, 0xbf, 0x4e, 0x5e, 0x4e, 0x75, 0x8a, 0x41,
  0x64, 0x00, 0x4e, 0x56, 0xff, 0xfa, 0x01, 0x08,
  0x2e, 0x2e, 0x00, 0xb6, 0xd0, 0x68, 0x3e, 0x80,
  0x2f, 0x0c, 0xa9, 0xfe, 0x64, 0x53, 0x69, 0x7a,
]);

function padPdfPassword(pwd: string): Buffer {
  const raw = Buffer.from(pwd, "latin1");
  const out = Buffer.alloc(32);
  const copyLen = Math.min(32, raw.length);
  raw.copy(out, 0, 0, copyLen);
  if (copyLen < 32) {
    PDF_PADDING.copy(out, copyLen, 0, 32 - copyLen);
  }
  return out;
}

function computePdfOwnerValue(ownerPwd: string, userPwd: string): Buffer {
  let hash = md5(padPdfPassword(ownerPwd || userPwd));
  for (let i = 0; i < 50; i++) {
    hash = md5(hash);
  }
  const ownerKey = hash.subarray(0, 16);
  let encrypted = rc4Transform(ownerKey, padPdfPassword(userPwd));
  for (let i = 1; i <= 19; i++) {
    const iterKey = Buffer.alloc(16);
    for (let k = 0; k < 16; k++) iterKey[k] = ownerKey[k] ^ i;
    encrypted = rc4Transform(iterKey, encrypted);
  }
  return encrypted;
}

function computePdfEncryptionKey(
  userPwd: string,
  oValue: Buffer,
  permissions: number,
  fileId: Buffer
): Buffer {
  const pBuf = Buffer.alloc(4);
  pBuf.writeInt32LE(permissions, 0);
  const input = Buffer.concat([padPdfPassword(userPwd), oValue, pBuf, fileId]);
  let hash = md5(input);
  for (let i = 0; i < 50; i++) {
    hash = md5(hash.subarray(0, 16));
  }
  return hash.subarray(0, 16);
}

function computePdfUserValue(encKey: Buffer, fileId: Buffer): Buffer {
  const step1 = md5(Buffer.concat([PDF_PADDING, fileId]));
  let out = rc4Transform(encKey, step1);
  for (let i = 1; i <= 19; i++) {
    const iterKey = Buffer.alloc(16);
    for (let k = 0; k < 16; k++) iterKey[k] = encKey[k] ^ i;
    out = rc4Transform(iterKey, out);
  }
  return Buffer.concat([out, crypto.randomBytes(16)]);
}

function objectEncryptionKey(baseKey: Buffer, objNum: number, genNum: number): Buffer {
  const suffix = Buffer.from([
    objNum & 0xff,
    (objNum >> 8) & 0xff,
    (objNum >> 16) & 0xff,
    genNum & 0xff,
    (genNum >> 8) & 0xff,
  ]);
  return md5(Buffer.concat([baseKey, suffix])).subarray(0, 16);
}

function encodePdfLiteral(buf: Buffer): Buffer {
  const parts: number[] = [0x28];
  for (let i = 0; i < buf.length; i++) {
    const b = buf[i];
    if (b === 0x28 || b === 0x29 || b === 0x5c) {
      parts.push(0x5c, b);
    } else if (b === 0x0d) {
      parts.push(0x5c, 0x72);
    } else if (b === 0x0a) {
      parts.push(0x5c, 0x6e);
    } else {
      parts.push(b);
    }
  }
  parts.push(0x29);
  return Buffer.from(parts);
}

function parsePdfLiteralString(buf: Buffer, startIdx: number): { raw: Buffer; nextIdx: number } {
  let i = startIdx + 1;
  let depth = 1;
  const out: number[] = [];
  while (i < buf.length && depth > 0) {
    const b = buf[i];
    if (b === 0x5c) {
      i++;
      if (i >= buf.length) break;
      const esc = buf[i];
      if (esc === 0x6e) out.push(0x0a);
      else if (esc === 0x72) out.push(0x0d);
      else if (esc === 0x74) out.push(0x09);
      else if (esc === 0x62) out.push(0x08);
      else if (esc === 0x66) out.push(0x0c);
      else if (esc >= 0x30 && esc <= 0x37) {
        let oct = esc - 0x30;
        let count = 1;
        while (count < 3 && i + 1 < buf.length && buf[i + 1] >= 0x30 && buf[i + 1] <= 0x37) {
          i++;
          oct = (oct << 3) + (buf[i] - 0x30);
          count++;
        }
        out.push(oct & 0xff);
      } else if (esc === 0x0d) {
        if (buf[i + 1] === 0x0a) i++;
      } else if (esc === 0x0a) {
        // escaped newline ignored
      } else {
        out.push(esc);
      }
      i++;
      continue;
    }
    if (b === 0x28) {
      depth++;
      out.push(b);
      i++;
      continue;
    }
    if (b === 0x29) {
      depth--;
      if (depth > 0) out.push(b);
      i++;
      continue;
    }
    out.push(b);
    i++;
  }
  return { raw: Buffer.from(out), nextIdx: i };
}

function encryptObjectDictionaryAndStreams(body: Buffer, objKey: Buffer): Buffer {
  const chunks: Buffer[] = [];
  let i = 0;
  while (i < body.length) {
    const b = body[i];
    // Skip comments
    if (b === 0x25) {
      const nl = body.indexOf(0x0a, i);
      const end = nl === -1 ? body.length : nl + 1;
      chunks.push(body.subarray(i, end));
      i = end;
      continue;
    }
    // Dict boundary `<<` or `>>`
    if (b === 0x3c && body[i + 1] === 0x3c) {
      chunks.push(body.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (b === 0x3e && body[i + 1] === 0x3e) {
      chunks.push(body.subarray(i, i + 2));
      i += 2;
      continue;
    }
    // Hex string `<...>`
    if (b === 0x3c) {
      const close = body.indexOf(0x3e, i + 1);
      if (close !== -1) {
        const hexText = body
          .subarray(i + 1, close)
          .toString("ascii")
          .replace(/\s+/g, "");
        const paddedHex = hexText.length % 2 === 1 ? `${hexText}0` : hexText;
        const plain = Buffer.from(paddedHex, "hex");
        const enc = rc4Transform(objKey, plain);
        chunks.push(Buffer.from(`<${enc.toString("hex")}>`, "ascii"));
        i = close + 1;
        continue;
      }
    }
    // Literal string `(...)`
    if (b === 0x28) {
      const { raw, nextIdx } = parsePdfLiteralString(body, i);
      const enc = rc4Transform(objKey, raw);
      chunks.push(encodePdfLiteral(enc));
      i = nextIdx;
      continue;
    }
    // Stream keyword
    if (
      b === 0x73 &&
      body.subarray(i, i + 6).toString("latin1") === "stream" &&
      (i === 0 || /\s/.test(String.fromCharCode(body[i - 1])))
    ) {
      let streamStart = i + 6;
      if (body[streamStart] === 0x0d && body[streamStart + 1] === 0x0a) streamStart += 2;
      else if (body[streamStart] === 0x0a) streamStart += 1;

      const endIdx = body.indexOf(Buffer.from("endstream", "ascii"), streamStart);
      if (endIdx !== -1) {
        let streamEnd = endIdx;
        if (streamEnd >= 2 && body[streamEnd - 2] === 0x0d && body[streamEnd - 1] === 0x0a) {
          streamEnd -= 2;
        } else if (streamEnd >= 1 && (body[streamEnd - 1] === 0x0a || body[streamEnd - 1] === 0x0d)) {
          streamEnd -= 1;
        }
        const plainStream = body.subarray(streamStart, streamEnd);
        const encStream = rc4Transform(objKey, plainStream);
        chunks.push(body.subarray(i, streamStart));
        chunks.push(encStream);
        chunks.push(Buffer.from("\nendstream", "ascii"));
        i = endIdx + "endstream".length;
        continue;
      }
    }

    chunks.push(body.subarray(i, i + 1));
    i++;
  }
  return Buffer.concat(chunks);
}

function aes256CbcNoPad(key: Buffer, iv: Buffer, data: Buffer): Buffer {
  const cipher = crypto.createCipheriv("aes-256-cbc", key, iv);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

function aes256CbcEncryptWithIv(fileKey: Buffer, plaintext: Buffer): Buffer {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv("aes-256-cbc", fileKey, iv);
  return Buffer.concat([iv, cipher.update(plaintext), cipher.final()]);
}

export function aes256CbcDecryptWithIv(fileKey: Buffer, ciphertext: Buffer): Buffer {
  const iv = ciphertext.subarray(0, 16);
  const body = ciphertext.subarray(16);
  const decipher = crypto.createDecipheriv("aes-256-cbc", fileKey, iv);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

/**
 * ISO 32000-2 Algorithm 2.B (Hash_R6) key derivation for PDF 2.0 AES-256 encryption.
 */
export function hashPdf20R6(
  passwordUtf8: Buffer,
  salt8: Buffer,
  u48: Buffer | null
): Buffer {
  const truncatedPwd = passwordUtf8.subarray(0, 127);
  const initialInput = u48
    ? Buffer.concat([truncatedPwd, salt8, u48])
    : Buffer.concat([truncatedPwd, salt8]);
  let k = crypto.createHash("sha256").update(initialInput).digest();

  for (let round = 0; ; round++) {
    const unit = u48
      ? Buffer.concat([truncatedPwd, k, u48])
      : Buffer.concat([truncatedPwd, k]);
    const k1 = Buffer.concat(Array(64).fill(unit));
    const aesKey = k.subarray(0, 16);
    const aesIv = k.subarray(16, 32);
    const cipher = crypto.createCipheriv("aes-128-cbc", aesKey, aesIv);
    cipher.setAutoPadding(false);
    const e = Buffer.concat([cipher.update(k1), cipher.final()]);

    let rem = 0;
    for (let i = 0; i < 16; i++) {
      rem = (rem * 256 + e[i]) % 3;
    }
    const alg = rem === 0 ? "sha256" : rem === 1 ? "sha384" : "sha512";
    k = crypto.createHash(alg).update(e).digest();

    const roundNum = round + 1;
    if (roundNum >= 64 && e[e.length - 1] <= roundNum - 32) {
      break;
    }
    if (roundNum >= 255) break;
  }
  return k.subarray(0, 32);
}

function encryptObjectDictionaryAndStreamsAes256(
  body: Buffer,
  fileKey: Buffer
): Buffer {
  const chunks: Buffer[] = [];
  let i = 0;
  let updatedDictLengthValue: number | null = null;

  // Pre-scan if object has a stream so we can adjust /Length before rewriting dict
  const streamKwIdx = (() => {
    const rawStr = body.toString("latin1");
    const m = rawStr.match(/\bstream(?:\r\n|\n)/);
    return m && m.index !== undefined ? m.index : -1;
  })();

  let encryptedStreamBuf: Buffer | null = null;
  let streamHeaderEnd = -1;
  let streamTrailingIdx = -1;
  if (streamKwIdx !== -1) {
    let sStart = streamKwIdx + 6;
    if (body[sStart] === 0x0d && body[sStart + 1] === 0x0a) sStart += 2;
    else if (body[sStart] === 0x0a) sStart += 1;
    const endIdx = body.indexOf(Buffer.from("endstream", "ascii"), sStart);
    if (endIdx !== -1) {
      let sEnd = endIdx;
      if (sEnd >= 2 && body[sEnd - 2] === 0x0d && body[sEnd - 1] === 0x0a) sEnd -= 2;
      else if (sEnd >= 1 && (body[sEnd - 1] === 0x0a || body[sEnd - 1] === 0x0d)) sEnd -= 1;
      encryptedStreamBuf = aes256CbcEncryptWithIv(fileKey, body.subarray(sStart, sEnd));
      updatedDictLengthValue = encryptedStreamBuf.length;
      streamHeaderEnd = sStart;
      streamTrailingIdx = endIdx;
    }
  }

  let effectivePrefix =
    streamKwIdx !== -1 && updatedDictLengthValue !== null
      ? body.subarray(0, streamKwIdx)
      : body;

  if (updatedDictLengthValue !== null) {
    const dictStr = effectivePrefix
      .toString("latin1")
      .replace(/(\/Length\s+)\d+/, `$1${updatedDictLengthValue}`);
    effectivePrefix = Buffer.from(dictStr, "latin1");
  }

  while (i < effectivePrefix.length) {
    const b = effectivePrefix[i];
    if (b === 0x25) {
      const nl = effectivePrefix.indexOf(0x0a, i);
      const end = nl === -1 ? effectivePrefix.length : nl + 1;
      chunks.push(effectivePrefix.subarray(i, end));
      i = end;
      continue;
    }
    if (b === 0x3c && effectivePrefix[i + 1] === 0x3c) {
      chunks.push(effectivePrefix.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (b === 0x3e && effectivePrefix[i + 1] === 0x3e) {
      chunks.push(effectivePrefix.subarray(i, i + 2));
      i += 2;
      continue;
    }
    if (b === 0x3c) {
      const close = effectivePrefix.indexOf(0x3e, i + 1);
      if (close !== -1) {
        const hexText = effectivePrefix
          .subarray(i + 1, close)
          .toString("ascii")
          .replace(/\s+/g, "");
        const paddedHex = hexText.length % 2 === 1 ? `${hexText}0` : hexText;
        const enc = aes256CbcEncryptWithIv(fileKey, Buffer.from(paddedHex, "hex"));
        chunks.push(Buffer.from(`<${enc.toString("hex")}>`, "ascii"));
        i = close + 1;
        continue;
      }
    }
    if (b === 0x28) {
      const { raw, nextIdx } = parsePdfLiteralString(effectivePrefix, i);
      const enc = aes256CbcEncryptWithIv(fileKey, raw);
      chunks.push(encodePdfLiteral(enc));
      i = nextIdx;
      continue;
    }
    chunks.push(effectivePrefix.subarray(i, i + 1));
    i++;
  }

  if (encryptedStreamBuf && streamHeaderEnd !== -1 && streamTrailingIdx !== -1) {
    chunks.push(Buffer.from("stream\n", "ascii"));
    chunks.push(encryptedStreamBuf);
    chunks.push(Buffer.from("\nendstream", "ascii"));
    chunks.push(body.subarray(streamTrailingIdx + "endstream".length));
  }

  return Buffer.concat(chunks);
}

/**
 * Applies PDF 2.0 AES-256 Standard Security Handler (V=5, R=6, /CFM /AESV3, 256-bit key)
 * with empty userPassword (no prompt to view/print) and Permissions P = -1340
 * (allows high-res printing & accessibility; disallows modifying/editing, copying,
 * annotations, form filling, and page assembly).
 */
export function lockPdfDisallowEditingWithKey(
  pdfBuffer: Buffer,
  ownerPasswordSecret?: string
): { pdf: Buffer; fileEncryptionKey: Buffer } {
  const latin = pdfBuffer.toString("latin1");
  const xrefPos = latin.lastIndexOf("\nxref\n");
  if (xrefPos === -1) {
    throw new Error("Invalid PDF structure for AES-256 locking.");
  }

  const trailerMatch = latin.slice(xrefPos).match(/trailer\s*<<([\s\S]*?)>>/);
  if (!trailerMatch) throw new Error("Missing PDF trailer.");

  const rootMatch = trailerMatch[1].match(/\/Root\s+(\d+\s+\d+\s+R)/);
  const infoMatch = trailerMatch[1].match(/\/Info\s+(\d+\s+\d+\s+R)/);
  if (!rootMatch) throw new Error("Missing /Root reference in PDF trailer.");

  const idMatch = trailerMatch[1].match(/\/ID\s*\[\s*<([0-9a-fA-F]+)>/);
  const fileId = idMatch
    ? Buffer.from(idMatch[1], "hex")
    : crypto.randomBytes(16);

  const permissions = -1340; // Allows printing; disallows editing/copying/assembly
  const fileKey = crypto.randomBytes(32);

  const uValidationSalt = crypto.randomBytes(8);
  const uKeySalt = crypto.randomBytes(8);
  const uHash = hashPdf20R6(Buffer.alloc(0), uValidationSalt, null);
  const uValue = Buffer.concat([uHash, uValidationSalt, uKeySalt]); // 48 bytes
  const uKeyHash = hashPdf20R6(Buffer.alloc(0), uKeySalt, null);
  const ueValue = aes256CbcNoPad(uKeyHash, Buffer.alloc(16, 0), fileKey); // 32 bytes

  const ownerPwd = Buffer.from(
    ownerPasswordSecret || crypto.randomBytes(24).toString("hex"),
    "utf8"
  );
  const oValidationSalt = crypto.randomBytes(8);
  const oKeySalt = crypto.randomBytes(8);
  const oHash = hashPdf20R6(ownerPwd, oValidationSalt, uValue);
  const oValue = Buffer.concat([oHash, oValidationSalt, oKeySalt]); // 48 bytes
  const oKeyHash = hashPdf20R6(ownerPwd, oKeySalt, uValue);
  const oeValue = aes256CbcNoPad(oKeyHash, Buffer.alloc(16, 0), fileKey); // 32 bytes

  const permsPlain = Buffer.alloc(16);
  permsPlain.writeInt32LE(permissions, 0);
  permsPlain.writeUInt32LE(0xffffffff, 4);
  permsPlain[8] = 0x54; // EncryptMetadata = 'T'
  permsPlain[9] = 0x61; // 'a'
  permsPlain[10] = 0x64; // 'd'
  permsPlain[11] = 0x62; // 'b'
  crypto.randomBytes(4).copy(permsPlain, 12);
  const ecb = crypto.createCipheriv("aes-256-ecb", fileKey, null);
  ecb.setAutoPadding(false);
  const permsEnc = Buffer.concat([ecb.update(permsPlain), ecb.final()]);

  const objRegex = /(\d+)\s+(\d+)\s+obj\b/g;
  const bodyLatin = latin.slice(0, xrefPos);
  const objHeaders: Array<{ num: number; gen: number; start: number; bodyStart: number }> = [];
  let maxNum = 0;
  let m: RegExpExecArray | null;
  while ((m = objRegex.exec(bodyLatin)) !== null) {
    const num = Number(m[1]);
    const gen = Number(m[2]);
    if (num > maxNum) maxNum = num;
    objHeaders.push({ num, gen, start: m.index, bodyStart: m.index + m[0].length });
  }

  const objects: Array<{ num: number; gen: number; rawBody: Buffer }> = [];
  for (const h of objHeaders) {
    const endIdx = bodyLatin.indexOf("\nendobj", h.bodyStart);
    const altEnd = endIdx !== -1 ? endIdx : bodyLatin.indexOf("endobj", h.bodyStart);
    if (altEnd === -1) continue;
    const rawSlice = pdfBuffer.subarray(h.bodyStart, altEnd);
    const encryptedBody = encryptObjectDictionaryAndStreamsAes256(rawSlice, fileKey);
    objects.push({ num: h.num, gen: h.gen, rawBody: encryptedBody });
  }

  const encryptObjNum = maxNum + 1;
  const firstObjIdx = objHeaders[0]?.start ?? 0;
  const rawHeader =
    firstObjIdx > 0
      ? pdfBuffer.subarray(0, firstObjIdx).toString("latin1").replace(/%PDF-1\.[0-6]/, "%PDF-1.7")
      : "%PDF-1.7\n";
  const prefix = Buffer.from(rawHeader, "latin1");

  const parts: Buffer[] = [prefix];
  let cursor = prefix.length;
  const offsets = new Map<number, { offset: number; gen: number }>();

  for (const obj of objects) {
    offsets.set(obj.num, { offset: cursor, gen: obj.gen });
    const head = Buffer.from(`${obj.num} ${obj.gen} obj`, "ascii");
    const tail = Buffer.from("\nendobj\n", "ascii");
    parts.push(head, obj.rawBody, tail);
    cursor += head.length + obj.rawBody.length + tail.length;
  }

  offsets.set(encryptObjNum, { offset: cursor, gen: 0 });
  const encryptBody = Buffer.from(
    `${encryptObjNum} 0 obj\n<<\n` +
      `/Filter /Standard\n/V 5\n/R 6\n/Length 256\n/P ${permissions}\n` +
      `/CF << /StdCF << /AuthEvent /DocOpen /CFM /AESV3 /Length 32 >> >>\n` +
      `/StmF /StdCF\n/StrF /StdCF\n` +
      `/O <${oValue.toString("hex")}>\n` +
      `/U <${uValue.toString("hex")}>\n` +
      `/OE <${oeValue.toString("hex")}>\n` +
      `/UE <${ueValue.toString("hex")}>\n` +
      `/Perms <${permsEnc.toString("hex")}>\n` +
      `>>\nendobj\n`,
    "ascii"
  );
  parts.push(encryptBody);
  cursor += encryptBody.length;

  const size = encryptObjNum + 1;
  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${size}\n0000000000 65535 f \n`];
  for (let n = 1; n < size; n++) {
    const entry = offsets.get(n);
    if (entry) {
      xrefLines.push(
        `${String(entry.offset).padStart(10, "0")} ${String(entry.gen).padStart(5, "0")} n \n`
      );
    } else {
      xrefLines.push("0000000000 65535 f \n");
    }
  }

  const fileIdHex = fileId.toString("hex");
  const infoLine = infoMatch ? `/Info ${infoMatch[1]}\n` : "";
  const trailerText =
    `trailer\n<<\n/Size ${size}\n/Root ${rootMatch[1]}\n${infoLine}/Encrypt ${encryptObjNum} 0 R\n/ID [<${fileIdHex}> <${fileIdHex}>]\n>>\nstartxref\n${xrefStart}\n%%EOF\n`;

  parts.push(Buffer.from(xrefLines.join("") + trailerText, "ascii"));
  return { pdf: Buffer.concat(parts), fileEncryptionKey: fileKey };
}

export function lockPdfDisallowEditing(
  pdfBuffer: Buffer,
  ownerPasswordSecret?: string
): Buffer {
  return lockPdfDisallowEditingWithKey(pdfBuffer, ownerPasswordSecret).pdf;
}

/**
 * Legacy helper retained only for backwards compatibility; use AES-256 lockPdfDisallowEditing above.
 */
export function lockPdfRc4Legacy(
  pdfBuffer: Buffer,
  ownerPasswordSecret?: string
): Buffer {
  const latin = pdfBuffer.toString("latin1");
  const xrefPos = latin.lastIndexOf("\nxref\n");
  if (xrefPos === -1) return pdfBuffer;

  const trailerMatch = latin.slice(xrefPos).match(/trailer\s*<<([\s\S]*?)>>/);
  if (!trailerMatch) return pdfBuffer;

  const rootMatch = trailerMatch[1].match(/\/Root\s+(\d+\s+\d+\s+R)/);
  const infoMatch = trailerMatch[1].match(/\/Info\s+(\d+\s+\d+\s+R)/);
  if (!rootMatch) return pdfBuffer;

  const idMatch = trailerMatch[1].match(/\/ID\s*\[\s*<([0-9a-fA-F]+)>/);
  const fileId = idMatch
    ? Buffer.from(idMatch[1], "hex")
    : crypto.randomBytes(16);

  const permissions = -1340;
  const ownerPwd = ownerPasswordSecret || crypto.randomBytes(24).toString("hex");
  const oValue = computePdfOwnerValue(ownerPwd, "");
  const encKey = computePdfEncryptionKey("", oValue, permissions, fileId);
  const uValue = computePdfUserValue(encKey, fileId);

  const objRegex = /(\d+)\s+(\d+)\s+obj\b([\s\S]*?)\bendobj\b/g;
  const objects: Array<{ num: number; gen: number; rawBody: Buffer }> = [];
  let maxNum = 0;

  const bodyLatin = latin.slice(0, xrefPos);
  let m: RegExpExecArray | null;
  while ((m = objRegex.exec(bodyLatin)) !== null) {
    const num = Number(m[1]);
    const gen = Number(m[2]);
    if (num > maxNum) maxNum = num;
    const bodyStart = m.index + m[0].indexOf("obj") + 3;
    const bodyEnd = m.index + m[0].lastIndexOf("endobj");
    const rawSlice = pdfBuffer.subarray(bodyStart, bodyEnd);
    const key = objectEncryptionKey(encKey, num, gen);
    const encryptedBody = encryptObjectDictionaryAndStreams(rawSlice, key);
    objects.push({ num, gen, rawBody: encryptedBody });
  }

  const encryptObjNum = maxNum + 1;
  const firstObjIdx = bodyLatin.search(/\d+\s+\d+\s+obj\b/);
  const prefix =
    firstObjIdx > 0 ? pdfBuffer.subarray(0, firstObjIdx) : Buffer.from("%PDF-1.3\n", "latin1");

  const parts: Buffer[] = [prefix];
  let cursor = prefix.length;
  const offsets = new Map<number, { offset: number; gen: number }>();

  for (const obj of objects) {
    offsets.set(obj.num, { offset: cursor, gen: obj.gen });
    const head = Buffer.from(`${obj.num} ${obj.gen} obj`, "ascii");
    const tail = Buffer.from("\nendobj\n", "ascii");
    parts.push(head, obj.rawBody, tail);
    cursor += head.length + obj.rawBody.length + tail.length;
  }

  offsets.set(encryptObjNum, { offset: cursor, gen: 0 });
  const encryptBody = Buffer.from(
    `${encryptObjNum} 0 obj\n<<\n/Filter /Standard\n/V 2\n/R 3\n/Length 128\n/P ${permissions}\n/O <${oValue.toString("hex")}>\n/U <${uValue.toString("hex")}>\n>>\nendobj\n`,
    "ascii"
  );
  parts.push(encryptBody);
  cursor += encryptBody.length;

  const size = encryptObjNum + 1;
  const xrefStart = cursor;
  const xrefLines = [`xref\n0 ${size}\n0000000000 65535 f \n`];
  for (let n = 1; n < size; n++) {
    const entry = offsets.get(n);
    if (entry) {
      xrefLines.push(
        `${String(entry.offset).padStart(10, "0")} ${String(entry.gen).padStart(5, "0")} n \n`
      );
    } else {
      xrefLines.push("0000000000 65535 f \n");
    }
  }

  const fileIdHex = fileId.toString("hex");
  const infoLine = infoMatch ? `/Info ${infoMatch[1]}\n` : "";
  const trailerText =
    `trailer\n<<\n/Size ${size}\n/Root ${rootMatch[1]}\n${infoLine}/Encrypt ${encryptObjNum} 0 R\n/ID [<${fileIdHex}> <${fileIdHex}>]\n>>\nstartxref\n${xrefStart}\n%%EOF\n`;

  parts.push(Buffer.from(xrefLines.join("") + trailerText, "ascii"));
  return Buffer.concat(parts);
}

// ─── Minimal ASN.1 DER + PKCS#12 + CMS SignedData for PAdES PDF signing ─────────

interface AsnNode {
  tag: number;
  constructed: boolean;
  headerLen: number;
  content: Buffer;
  raw: Buffer;
  children: AsnNode[];
}

function readDer(buf: Buffer, offset = 0): AsnNode {
  const tag = buf[offset];
  const constructed = (tag & 0x20) !== 0;
  let pos = offset + 1;
  let len = buf[pos++];
  if (len & 0x80) {
    const numBytes = len & 0x7f;
    len = 0;
    for (let i = 0; i < numBytes; i++) {
      len = (len << 8) | buf[pos++];
    }
  }
  const headerLen = pos - offset;
  const content = buf.subarray(pos, pos + len);
  const raw = buf.subarray(offset, pos + len);
  const children: AsnNode[] = [];
  if (constructed) {
    let childPos = 0;
    while (childPos < content.length) {
      const child = readDer(content, childPos);
      children.push(child);
      childPos += child.raw.length;
    }
  }
  return { tag, constructed, headerLen, content, raw, children };
}

function derLen(len: number): Buffer {
  if (len < 128) return Buffer.from([len]);
  const bytes: number[] = [];
  let rem = len;
  while (rem > 0) {
    bytes.unshift(rem & 0xff);
    rem >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

function derTlv(tag: number, content: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLen(content.length), content]);
}

function derSeq(...items: Buffer[]): Buffer {
  return derTlv(0x30, Buffer.concat(items));
}

function derSet(...items: Buffer[]): Buffer {
  return derTlv(0x31, Buffer.concat(items));
}

function derOid(oid: string): Buffer {
  const parts = oid.split(".").map(Number);
  const out: number[] = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let v = parts[i];
    const tmp: number[] = [];
    tmp.unshift(v & 0x7f);
    v >>= 7;
    while (v > 0) {
      tmp.unshift((v & 0x7f) | 0x80);
      v >>= 7;
    }
    out.push(...tmp);
  }
  return derTlv(0x06, Buffer.from(out));
}

function decodeOid(buf: Buffer): string {
  if (buf.length === 0) return "";
  const out: number[] = [Math.floor(buf[0] / 40), buf[0] % 40];
  let val = 0;
  for (let i = 1; i < buf.length; i++) {
    val = (val << 7) | (buf[i] & 0x7f);
    if ((buf[i] & 0x80) === 0) {
      out.push(val);
      val = 0;
    }
  }
  return out.join(".");
}

function derInt(bufOrNum: Buffer | number): Buffer {
  let buf =
    typeof bufOrNum === "number"
      ? Buffer.from(bufOrNum.toString(16).padStart(2, "0"), "hex")
      : bufOrNum;
  if (buf.length === 0) buf = Buffer.from([0]);
  if (buf[0] & 0x80) buf = Buffer.concat([Buffer.from([0]), buf]);
  return derTlv(0x02, buf);
}

// Pure TS RC2-CBC decryption (RFC 2268) for legacy PKCS#12 CertBags/KeyBags
const RC2_PITABLE = [
  0xd9, 0x78, 0xf9, 0xc4, 0x19, 0xdd, 0xb5, 0xed, 0x28, 0xe9, 0xfd, 0x79, 0x4a, 0xa0, 0xd8, 0x9d,
  0xc6, 0x7e, 0x37, 0x83, 0x2b, 0x76, 0x53, 0x8e, 0x62, 0x4c, 0x64, 0x88, 0x44, 0x8b, 0xfb, 0xa2,
  0x17, 0x9a, 0x59, 0xf5, 0x87, 0xb3, 0x4f, 0x13, 0x61, 0x45, 0x6d, 0x8d, 0x09, 0x81, 0x7d, 0x32,
  0xbd, 0x8f, 0x40, 0xeb, 0x86, 0xb7, 0x7b, 0x0b, 0xf0, 0x95, 0x21, 0x22, 0x5c, 0x6b, 0x4e, 0x82,
  0x54, 0xd6, 0x65, 0x93, 0xce, 0x60, 0xb2, 0x1c, 0x73, 0x56, 0xc0, 0x14, 0xa7, 0x8c, 0xf1, 0xdc,
  0x12, 0x75, 0xca, 0x1f, 0x3b, 0xbe, 0xe4, 0xd1, 0x42, 0x3d, 0xd4, 0x30, 0xa3, 0x3c, 0xb6, 0x26,
  0x6f, 0xbf, 0x0e, 0xda, 0x46, 0x69, 0x07, 0x57, 0x27, 0xf2, 0x1d, 0x9b, 0xbc, 0x94, 0x43, 0x03,
  0xf8, 0x11, 0xc7, 0xf6, 0x90, 0xef, 0x3e, 0xe7, 0x06, 0xc3, 0xd5, 0x2f, 0xc8, 0x66, 0x1e, 0xd7,
  0x08, 0xe8, 0xea, 0xde, 0x80, 0x52, 0xee, 0xf7, 0x84, 0xaa, 0x72, 0xac, 0x35, 0x4d, 0x6a, 0x2a,
  0x96, 0x1a, 0xd2, 0x71, 0x5a, 0x15, 0x49, 0x74, 0x4b, 0x9f, 0xd0, 0x5e, 0x04, 0x18, 0xa4, 0xec,
  0xc2, 0xe0, 0x41, 0x6e, 0x0f, 0x51, 0xcb, 0xcc, 0x24, 0x91, 0xaf, 0x50, 0xa1, 0xf4, 0x70, 0x39,
  0x99, 0x7c, 0x3a, 0x85, 0x23, 0xb8, 0xb4, 0x7a, 0xfc, 0x02, 0x36, 0x5b, 0x25, 0x55, 0x97, 0x31,
  0x2d, 0x5d, 0xfa, 0x98, 0xe3, 0x8a, 0x92, 0xae, 0x05, 0xdf, 0x29, 0x10, 0x67, 0x6c, 0xba, 0xc9,
  0xd3, 0x00, 0xe6, 0xcf, 0xe1, 0x9e, 0xa8, 0x2c, 0x63, 0x16, 0x01, 0x3f, 0x58, 0xe2, 0x89, 0xa9,
  0x0d, 0x38, 0x34, 0x1b, 0xab, 0x33, 0xff, 0xb0, 0xbb, 0x48, 0x0c, 0x5f, 0xb9, 0xb1, 0xcd, 0x2e,
  0xc5, 0xf3, 0xdb, 0x47, 0xe5, 0xa5, 0x9c, 0x77, 0x0a, 0xa6, 0x20, 0x68, 0xfe, 0x7f, 0xc1, 0xad,
];

function rc2KeySchedule(key: Buffer, bits: number): Uint16Array {
  const L = new Uint8Array(128);
  for (let i = 0; i < key.length; i++) L[i] = key[i];
  const t8 = Math.floor((bits + 7) / 8);
  const tm = 255 >> (8 * t8 - bits);
  for (let i = key.length; i < 128; i++) {
    L[i] = RC2_PITABLE[(L[i - 1] + L[i - key.length]) & 0xff];
  }
  L[128 - t8] = RC2_PITABLE[L[128 - t8] & tm];
  for (let i = 127 - t8; i >= 0; i--) {
    L[i] = RC2_PITABLE[L[i + 1] ^ L[i + t8]];
  }
  const K = new Uint16Array(64);
  for (let i = 0; i < 64; i++) K[i] = L[2 * i] | (L[2 * i + 1] << 8);
  return K;
}

function ror16(v: number, n: number): number {
  return ((v >>> n) | (v << (16 - n))) & 0xffff;
}

function rc2DecryptCbc(key: Buffer, iv: Buffer, data: Buffer, bits = 40): Buffer {
  const K = rc2KeySchedule(key, bits);
  const out = Buffer.alloc(data.length);
  let prev: Uint8Array = Buffer.from(iv.subarray(0, 8));
  for (let off = 0; off < data.length; off += 8) {
    let r0 = data.readUInt16LE(off);
    let r1 = data.readUInt16LE(off + 2);
    let r2 = data.readUInt16LE(off + 4);
    let r3 = data.readUInt16LE(off + 6);
    const invMix = (jBase: number) => {
      r3 = (ror16(r3, 5) - (r0 & ~r2) - (r1 & r2) - K[jBase + 3]) & 0xffff;
      r2 = (ror16(r2, 3) - (r3 & ~r1) - (r0 & r1) - K[jBase + 2]) & 0xffff;
      r1 = (ror16(r1, 2) - (r2 & ~r0) - (r3 & r0) - K[jBase + 1]) & 0xffff;
      r0 = (ror16(r0, 1) - (r1 & ~r3) - (r2 & r3) - K[jBase]) & 0xffff;
    };
    const invMash = () => {
      r3 = (r3 - K[r2 & 63]) & 0xffff;
      r2 = (r2 - K[r1 & 63]) & 0xffff;
      r1 = (r1 - K[r0 & 63]) & 0xffff;
      r0 = (r0 - K[r3 & 63]) & 0xffff;
    };
    for (let i = 60; i >= 44; i -= 4) invMix(i);
    invMash();
    for (let i = 40; i >= 20; i -= 4) invMix(i);
    invMash();
    for (let i = 16; i >= 0; i -= 4) invMix(i);

    const block = Buffer.allocUnsafe(8);
    block.writeUInt16LE(r0, 0);
    block.writeUInt16LE(r1, 2);
    block.writeUInt16LE(r2, 4);
    block.writeUInt16LE(r3, 6);
    for (let k = 0; k < 8; k++) out[off + k] = block[k] ^ prev[k];
    prev = data.subarray(off, off + 8);
  }
  const pad = out[out.length - 1];
  if (pad >= 1 && pad <= 8) return out.subarray(0, out.length - pad);
  return out;
}

function pkcs12Kdf(
  password: string,
  salt: Buffer,
  iterations: number,
  id: number,
  outLen: number,
  hashAlg = "sha1"
): Buffer {
  const u = 64;
  const v = hashAlg === "sha256" ? 32 : 20;
  const pwdBytes: number[] = [];
  for (let i = 0; i < password.length; i++) {
    const code = password.charCodeAt(i);
    pwdBytes.push((code >> 8) & 0xff, code & 0xff);
  }
  if (password.length > 0) pwdBytes.push(0, 0);
  const P = Buffer.from(pwdBytes);

  const D = Buffer.alloc(u, id);
  const S = Buffer.alloc(Math.ceil(salt.length / u) * u);
  for (let i = 0; i < S.length; i++) S[i] = salt[i % salt.length];
  const Pbuf = P.length ? Buffer.alloc(Math.ceil(P.length / u) * u) : Buffer.alloc(0);
  for (let i = 0; i < Pbuf.length; i++) Pbuf[i] = P[i % P.length];
  const I = Buffer.concat([S, Pbuf]);

  const blocks = Math.ceil(outLen / v);
  const result: Buffer[] = [];
  for (let i = 0; i < blocks; i++) {
    let A = crypto.createHash(hashAlg).update(D).update(I).digest();
    for (let r = 1; r < iterations; r++) {
      A = crypto.createHash(hashAlg).update(A).digest();
    }
    result.push(A);
    if (i + 1 < blocks && I.length > 0) {
      const B = Buffer.alloc(u);
      for (let k = 0; k < u; k++) B[k] = A[k % A.length];
      const c = Math.floor(I.length / u);
      for (let j = 0; j < c; j++) {
        let carry = 1;
        for (let k = u - 1; k >= 0; k--) {
          const idx = j * u + k;
          const sum = I[idx] + B[k] + carry;
          I[idx] = sum & 0xff;
          carry = sum >> 8;
        }
      }
    }
  }
  return Buffer.concat(result).subarray(0, outLen);
}

function decryptPbesAlgorithm(algNode: AsnNode, cipherBytes: Buffer, password: string): Buffer {
  const algOid = decodeOid(algNode.children[0].content);
  const param = algNode.children[1];

  // PBES2 (1.2.840.113549.1.5.13)
  if (algOid === "1.2.840.113549.1.5.13") {
    const kdfNode = param.children[0];
    const encNode = param.children[1];
    const kdfParams = kdfNode.children[1];
    const salt = kdfParams.children[0].content;
    const iter = kdfParams.children[1].content.readUIntBE(0, kdfParams.children[1].content.length);
    let prf = "sha1";
    for (const c of kdfParams.children.slice(2)) {
      if (c.tag === 0x30 && c.children[0]) {
        const prfOid = decodeOid(c.children[0].content);
        if (prfOid === "1.2.840.113549.2.9") prf = "sha256";
      }
    }
    const encOid = decodeOid(encNode.children[0].content);
    const iv = encNode.children[1].content;
    let cipherName = "aes-256-cbc";
    let keyLen = 32;
    if (encOid === "2.16.840.1.101.3.4.1.2") {
      cipherName = "aes-128-cbc";
      keyLen = 16;
    } else if (encOid === "1.2.840.113549.3.7") {
      cipherName = "des-ede3-cbc";
      keyLen = 24;
    }
    const key = crypto.pbkdf2Sync(password, salt, iter, keyLen, prf);
    const decipher = crypto.createDecipheriv(cipherName, key, iv);
    return Buffer.concat([decipher.update(cipherBytes), decipher.final()]);
  }

  // PKCS#12 PBES1
  const salt = param.children[0].content;
  const iter = param.children[1].content.readUIntBE(0, param.children[1].content.length);

  if (algOid === "1.2.840.113549.1.12.1.3") {
    // pbeWithSHAAnd3-KeyTripleDES-CBC
    const key = pkcs12Kdf(password, salt, iter, 1, 24);
    const iv = pkcs12Kdf(password, salt, iter, 2, 8);
    const decipher = crypto.createDecipheriv("des-ede3-cbc", key, iv);
    return Buffer.concat([decipher.update(cipherBytes), decipher.final()]);
  }

  if (algOid === "1.2.840.113549.1.12.1.6") {
    // pbeWithSHAAnd40BitRC2-CBC
    const key = pkcs12Kdf(password, salt, iter, 1, 5);
    const iv = pkcs12Kdf(password, salt, iter, 2, 8);
    return rc2DecryptCbc(key, iv, cipherBytes, 40);
  }

  throw new Error(`Unsupported PKCS#12 PBE algorithm OID: ${algOid}`);
}

function unwrapExplicitOctetString(node: AsnNode): Buffer {
  if (node.tag === 0x04) return node.content;
  if (node.tag === 0xa0 && node.children[0]) {
    return unwrapExplicitOctetString(node.children[0]);
  }
  return node.content;
}

export function extractCredentialsFromPkcs12(
  p12Buffer: Buffer,
  password: string
): { privateKey: crypto.KeyObject; certificatesDer: Buffer[]; signerCommonName: string } {
  const pfx = readDer(p12Buffer);
  const authSafeContentInfo = pfx.children[1];
  const authSafeBytes = unwrapExplicitOctetString(authSafeContentInfo.children[1]);
  const authSafeSeq = readDer(authSafeBytes);

  let privateKeyDer: Buffer | null = null;
  const certificatesDer: Buffer[] = [];

  const processSafeContents = (safeContentsBytes: Buffer) => {
    const safeContents = readDer(safeContentsBytes);
    for (const safeBag of safeContents.children) {
      const bagOid = decodeOid(safeBag.children[0].content);
      const bagValue = readDer(safeBag.children[1].content);

      if (bagOid === "1.2.840.113549.1.12.10.1.2") {
        // pkcs8ShroudedKeyBag
        const encAlg = bagValue.children[0];
        const encryptedData = bagValue.children[1].content;
        privateKeyDer = decryptPbesAlgorithm(encAlg, encryptedData, password);
      } else if (bagOid === "1.2.840.113549.1.12.10.1.1") {
        // keyBag
        privateKeyDer = bagValue.raw;
      } else if (bagOid === "1.2.840.113549.1.12.10.1.3") {
        // certBag (x509Certificate = 1.2.840.113549.1.9.22.1)
        const certOctet = bagValue.children[1];
        certificatesDer.push(unwrapExplicitOctetString(certOctet));
      }
    }
  };

  for (const ci of authSafeSeq.children) {
    const ciOid = decodeOid(ci.children[0].content);
    if (ciOid === "1.2.840.113549.1.7.1") {
      // data
      processSafeContents(unwrapExplicitOctetString(ci.children[1]));
    } else if (ciOid === "1.2.840.113549.1.7.6") {
      // encryptedData
      const encDataSeq = readDer(ci.children[1].content);
      const encContentInfo = encDataSeq.children[1];
      const alg = encContentInfo.children[1];
      const cipherOctet = encContentInfo.children[2].content;
      const decrypted = decryptPbesAlgorithm(alg, cipherOctet, password);
      processSafeContents(decrypted);
    }
  }

  if (!privateKeyDer || certificatesDer.length === 0) {
    throw new Error("Could not extract private key and certificate from PKCS#12 bundle.");
  }

  const privateKey = crypto.createPrivateKey({
    key: privateKeyDer,
    format: "der",
    type: "pkcs8",
  });

  const leafX509 = new crypto.X509Certificate(certificatesDer[0]);
  const signerCommonName = leafX509.subject.match(/CN=([^\n]+)/)?.[1]?.trim() || "Tamizh Tech Private Limited";

  return { privateKey, certificatesDer, signerCommonName };
}

function buildCmsSignedData(
  digest: Buffer,
  privateKey: crypto.KeyObject,
  certificatesDer: Buffer[]
): Buffer {
  const leafDer = certificatesDer[0];
  const leafNode = readDer(leafDer);
  const tbsCert = leafNode.children[0];
  let idx = 0;
  if ((tbsCert.children[0].tag & 0xa0) === 0xa0) idx = 1; // explicit [0] version
  const serialNode = tbsCert.children[idx];
  const issuerNode = tbsCert.children[idx + 2];

  const oidSha256 = derSeq(derOid("2.16.840.1.101.3.4.2.1"), Buffer.from([0x05, 0x00]));
  const contentTypeAttr = derSeq(derOid("1.2.840.113549.1.9.3"), derSet(derOid("1.2.840.113549.1.7.1")));
  const messageDigestAttr = derSeq(derOid("1.2.840.113549.1.9.4"), derSet(derTlv(0x04, digest)));

  const now = new Date();
  const utc =
    String(now.getUTCFullYear()).slice(-2) +
    String(now.getUTCMonth() + 1).padStart(2, "0") +
    String(now.getUTCDate()).padStart(2, "0") +
    String(now.getUTCHours()).padStart(2, "0") +
    String(now.getUTCMinutes()).padStart(2, "0") +
    String(now.getUTCSeconds()).padStart(2, "0") +
    "Z";
  const signingTimeAttr = derSeq(
    derOid("1.2.840.113549.1.9.5"),
    derSet(derTlv(0x17, Buffer.from(utc, "ascii")))
  );

  const signedAttrsContent = Buffer.concat([contentTypeAttr, signingTimeAttr, messageDigestAttr]);
  const signedAttrsForSig = derTlv(0x31, signedAttrsContent);
  const signature = crypto.sign("sha256", signedAttrsForSig, privateKey);

  const keyType = privateKey.asymmetricKeyType;
  const sigAlg =
    keyType === "ec"
      ? derSeq(derOid("1.2.840.10045.4.3.2"))
      : derSeq(derOid("1.2.840.113549.1.1.11"), Buffer.from([0x05, 0x00]));

  const signerInfo = derSeq(
    derInt(1),
    derSeq(issuerNode.raw, serialNode.raw),
    oidSha256,
    derTlv(0xa0, signedAttrsContent),
    sigAlg,
    derTlv(0x04, signature)
  );

  const certsTag = derTlv(0xa0, Buffer.concat(certificatesDer));
  const signedData = derSeq(
    derInt(1),
    derSet(oidSha256),
    derSeq(derOid("1.2.840.113549.1.7.1")),
    certsTag,
    derSet(signerInfo)
  );

  return derSeq(derOid("1.2.840.113549.1.7.2"), derTlv(0xa0, signedData));
}

export function resolveSigningCertFromEnv(): {
  p12Buffer: Buffer;
  password: string;
} | null {
  const raw = process.env.PEOPLE_SIGNING_CERT_P12?.trim();
  const password = process.env.PEOPLE_SIGNING_CERT_PASSWORD ?? "";
  if (!raw) return null;

  // Support either file path or base64-encoded PKCS#12
  if (raw.endsWith(".p12") || raw.endsWith(".pfx") || fs.existsSync(raw)) {
    return { p12Buffer: fs.readFileSync(raw), password };
  }
  return { p12Buffer: Buffer.from(raw, "base64"), password };
}

/**
 * Appends a PAdES / CMS detached signature incremental update to a PDF buffer.
 */
export function signPdfWithPkcs12(
  pdfBuffer: Buffer,
  p12Buffer: Buffer,
  password: string,
  reason = "Authorized Official Letter Issued by Tamizh Tech Private Limited",
  encryptionFileKey?: Buffer
): { signedPdf: Buffer; signerCommonName: string } {
  const { privateKey, certificatesDer, signerCommonName } = extractCredentialsFromPkcs12(
    p12Buffer,
    password
  );

  const latin = pdfBuffer.toString("latin1");
  const xrefPos = latin.lastIndexOf("\nxref\n");
  if (xrefPos === -1) throw new Error("Invalid PDF structure for PAdES signing.");
  const startxrefMatch = latin.slice(xrefPos).match(/startxref\s+(\d+)/);
  const trailerMatch = latin.slice(xrefPos).match(/trailer\s*<<([\s\S]*?)>>/);
  if (!startxrefMatch || !trailerMatch) {
    throw new Error("Missing PDF trailer/startxref for PAdES signing.");
  }

  const prevXrefOffset = Number(startxrefMatch[1]);
  const sizeMatch = trailerMatch[1].match(/\/Size\s+(\d+)/);
  const rootMatch = trailerMatch[1].match(/\/Root\s+(\d+)\s+(\d+)\s+R/);
  const infoMatch = trailerMatch[1].match(/\/Info\s+(\d+\s+\d+\s+R)/);
  const encryptMatch = trailerMatch[1].match(/\/Encrypt\s+(\d+\s+\d+\s+R)/);
  const idMatch = trailerMatch[1].match(/\/ID\s*(\[[^\]]+\])/);

  const prevSize = Number(sizeMatch?.[1] || 20);
  const rootNum = Number(rootMatch?.[1] || 1);
  const rootObjRegex = new RegExp(`\\b${rootNum}\\s+0\\s+obj\\s*<<([\\s\\S]*?)>>\\s*endobj`);
  const rootBody = latin.match(rootObjRegex)?.[1] || "";

  const pageMatch = latin.match(/(\d+)\s+0\s+obj\s*<<[\s\S]*?\/Type\s*\/Page\b([\s\S]*?)>>\s*endobj/);
  const firstPageNum = Number(pageMatch?.[1] || 1);
  const firstPageBody = pageMatch?.[2] || "";

  const sigObjNum = prevSize;
  const widgetObjNum = prevSize + 1;
  const newSize = prevSize + 2;

  const placeholderHexLen = 8192; // 4096 bytes DER CMS capacity
  const byteRangePlaceholder = "/ByteRange [0000000000 0000000000 0000000000 0000000000]";
  const contentsPlaceholder = `<${"0".repeat(placeholderHexLen)}>`;

  const encPdfStr = (s: string) => {
    const clean = s.replace(/[()\\]/g, "");
    if (!encryptionFileKey) return Buffer.from(`(${clean})`, "latin1");
    return encodePdfLiteral(aes256CbcEncryptWithIv(encryptionFileKey, Buffer.from(clean, "latin1")));
  };

  const sigDict =
    `${sigObjNum} 0 obj\n<<\n` +
    `/Type /Sig\n/Filter /Adobe.PPKLite\n/SubFilter /ETSI.CAdES.detached\n` +
    `${byteRangePlaceholder}\n` +
    `/Contents ${contentsPlaceholder}\n` +
    `/Name ${encPdfStr(signerCommonName).toString("latin1")}\n` +
    `/Reason ${encPdfStr(reason).toString("latin1")}\n` +
    `/Location ${encPdfStr("Coimbatore, India").toString("latin1")}\n` +
    `/Reference [<< /Type /SigRef /TransformMethod /DocMDP /TransformParams << /Type /TransformParams /P 1 /V /1.2 >> >>]\n` +
    `>>\nendobj\n`;

  const widgetDict =
    `${widgetObjNum} 0 obj\n<<\n` +
    `/Type /Annot\n/Subtype /Widget\n/FT /Sig\n/Rect [0 0 0 0]\n/F 132\n` +
    `/T ${encPdfStr("TTPLAuthorizedSignature").toString("latin1")}\n/V ${sigObjNum} 0 R\n/P ${firstPageNum} 0 R\n` +
    `>>\nendobj\n`;

  const cleanRootInner = rootBody
    .replace(/\/AcroForm\s*<<[\s\S]*?>>/g, "")
    .replace(/\/Perms\s*<<[\s\S]*?>>/g, "")
    .trim();
  const updatedRoot =
    `${rootNum} 0 obj\n<<\n${cleanRootInner}\n` +
    `/AcroForm << /Fields [${widgetObjNum} 0 R] /SigFlags 3 >>\n` +
    `/Perms << /DocMDP ${sigObjNum} 0 R >>\n` +
    `>>\nendobj\n`;

  const cleanPageInner = firstPageBody.trim();
  const existingAnnots = cleanPageInner.match(/\/Annots\s*\[([^\]]*)\]/);
  const updatedPageBody = existingAnnots
    ? cleanPageInner.replace(
        /\/Annots\s*\[([^\]]*)\]/,
        `/Annots [${existingAnnots[1].trim()} ${widgetObjNum} 0 R]`
      )
    : `${cleanPageInner}\n/Annots [${widgetObjNum} 0 R]`;
  const updatedPage = `${firstPageNum} 0 obj\n<<\n${updatedPageBody}\n>>\nendobj\n`;

  const baseOffset = pdfBuffer.length;
  const sigOffset = baseOffset;
  const widgetOffset = sigOffset + Buffer.byteLength(sigDict, "latin1");
  const rootOffset = widgetOffset + Buffer.byteLength(widgetDict, "latin1");
  const pageOffset = rootOffset + Buffer.byteLength(updatedRoot, "latin1");
  const newXrefOffset = pageOffset + Buffer.byteLength(updatedPage, "latin1");

  const pad10 = (n: number) => String(n).padStart(10, "0");
  const newXref =
    `xref\n` +
    `${rootNum} 1\n${pad10(rootOffset)} 00000 n \n` +
    (firstPageNum !== rootNum ? `${firstPageNum} 1\n${pad10(pageOffset)} 00000 n \n` : "") +
    `${sigObjNum} 2\n${pad10(sigOffset)} 00000 n \n${pad10(widgetOffset)} 00000 n \n`;

  const infoPart = infoMatch ? `/Info ${infoMatch[1]}\n` : "";
  const encPart = encryptMatch ? `/Encrypt ${encryptMatch[1]}\n` : "";
  const idPart = idMatch ? `/ID ${idMatch[1]}\n` : "";
  const newTrailer =
    `trailer\n<<\n/Size ${newSize}\n/Prev ${prevXrefOffset}\n/Root ${rootNum} 0 R\n${infoPart}${encPart}${idPart}>>\n` +
    `startxref\n${newXrefOffset}\n%%EOF\n`;

  const updateChunk = Buffer.from(
    sigDict + widgetDict + updatedRoot + (firstPageNum !== rootNum ? updatedPage : "") + newXref + newTrailer,
    "latin1"
  );
  const working = Buffer.concat([pdfBuffer, updateChunk]);

  const contentsStart = working.indexOf(Buffer.from(`/Contents ${contentsPlaceholder}`, "latin1")) + "/Contents ".length;
  const contentsEnd = contentsStart + contentsPlaceholder.length;
  const byteRangeStr = `/ByteRange [0 ${contentsStart} ${contentsEnd} ${working.length - contentsEnd}]`;
  const byteRangeBuf = Buffer.from(byteRangeStr.padEnd(byteRangePlaceholder.length, " "), "latin1");
  const brPos = working.indexOf(Buffer.from(byteRangePlaceholder, "latin1"));
  byteRangeBuf.copy(working, brPos);

  const hash = crypto
    .createHash("sha256")
    .update(working.subarray(0, contentsStart))
    .update(working.subarray(contentsEnd))
    .digest();

  const cmsDer = buildCmsSignedData(hash, privateKey, certificatesDer);
  const cmsHex = cmsDer.toString("hex");
  if (cmsHex.length > placeholderHexLen) {
    throw new Error("CMS signature exceeds reserved PDF placeholder size.");
  }
  const paddedHex = cmsHex.padEnd(placeholderHexLen, "0");
  Buffer.from(`<${paddedHex}>`, "latin1").copy(working, contentsStart);

  return { signedPdf: working, signerCommonName };
}
