/**
 * Zero-dependency offline PDF byte scanner for the extension popup.
 * Pure byte-level checks — never uploads, never executes PDF scripts, and
 * uses only non-backtracking character classes / literal searches.
 */

const INFO_KEYS = ['Title', 'Author', 'Creator', 'Producer', 'Subject', 'Keywords'];

const MARKER_KEYS = [
  ['xmpMetadata', 'Metadata'],
  ['annotations', 'Annots'],
  ['formFields', 'AcroForm'],
  ['outlines', 'Outlines'],
  ['thumbnails', 'Thumb'],
  ['attachments', 'EmbeddedFiles'],
  ['javascript', 'JavaScript'],
  ['optionalContent', 'OCProperties'],
  ['pieceInfo', 'PieceInfo'],
  ['encrypted', 'Encrypt'],
];

const MARKER_PATTERNS = MARKER_KEYS.map(([key, pdfName]) => [
  key,
  new RegExp(`/${pdfName}(?![A-Za-z0-9])`),
]);

export const MAX_SCAN_BYTES = 25 * 1024 * 1024;
const MAX_OBJSTM_STREAMS = 20;
const MAX_SINGLE_OBJSTM_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_OBJSTM_BYTES = 6 * 1024 * 1024;

const encoder = new TextEncoder();
const STREAM_MARKER = encoder.encode('stream');
const ENDSTREAM_MARKER = encoder.encode('endstream');

const latin1Decoder = new TextDecoder('latin1');

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return new Uint8Array(0);
}

function emptyMarkers() {
  return Object.fromEntries(MARKER_KEYS.map(([key]) => [key, false]));
}

function countOccurrences(text, needle) {
  let count = 0;
  let idx = text.indexOf(needle);
  while (idx !== -1) {
    count++;
    idx = text.indexOf(needle, idx + needle.length);
  }
  return count;
}

function sanitizeValue(raw) {
  // Only plain printable single-line text; truncate to 80 chars.
  const cleaned = raw
    .replace(/\r/g, ' ')
    .replace(/\n/g, ' ')
    .replace(/\t/g, ' ')
    .replace(/\\([()\\])/g, '$1')
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 80);
}

function extractInfoFields(text, target = {}) {
  for (const key of INFO_KEYS) {
    if (Object.prototype.hasOwnProperty.call(target, key)) continue;
    const literalRe = new RegExp(`/${key}\\s*\\(([^()\\r\\n]{0,300})\\)`);
    const literalMatch = literalRe.exec(text);
    if (literalMatch) {
      const value = sanitizeValue(literalMatch[1]);
      if (value.length > 0) target[key] = value;
      continue;
    }
    const hexRe = new RegExp(`/${key}\\s*<([0-9A-Fa-f\\s]{2,600})>`);
    if (hexRe.test(text)) {
      target[key] = '(encoded)';
    }
  }
  return target;
}

function indexOfBytes(haystack, needle, from) {
  const limit = haystack.length - needle.length;
  const first = needle[0];
  for (let i = Math.max(0, from); i <= limit; i++) {
    if (haystack[i] !== first) continue;
    let match = true;
    for (let j = 1; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        match = false;
        break;
      }
    }
    if (match) return i;
  }
  return -1;
}

function trimStreamBoundary(bytes, start, end) {
  let s = start;
  let e = end;
  if (s < e && bytes[s] === 0x0d && s + 1 < e && bytes[s + 1] === 0x0a) {
    s += 2;
  } else if (s < e && bytes[s] === 0x0a) {
    s += 1;
  }
  if (e > s && bytes[e - 1] === 0x0a) {
    e -= 1;
    if (e > s && bytes[e - 1] === 0x0d) e -= 1;
  } else if (e > s && bytes[e - 1] === 0x0d) {
    e -= 1;
  }
  return [s, e];
}

function findObjStmStreams(bytes) {
  const streams = [];
  let searchFrom = 0;
  let segmentStart = 0;
  let streamCount = 0;

  while (searchFrom < bytes.length) {
    const streamPos = indexOfBytes(bytes, STREAM_MARKER, searchFrom);
    if (streamPos === -1) break;

    // Skip "endstream" occurrences.
    if (
      streamPos >= 3 &&
      bytes[streamPos - 3] === 0x65 &&
      bytes[streamPos - 2] === 0x6e &&
      bytes[streamPos - 1] === 0x64
    ) {
      searchFrom = streamPos + STREAM_MARKER.length;
      continue;
    }

    const endStreamPos = indexOfBytes(
      bytes,
      ENDSTREAM_MARKER,
      streamPos + STREAM_MARKER.length
    );
    if (endStreamPos === -1) break;

    const dictText = latin1Decoder.decode(
      bytes.subarray(segmentStart, streamPos)
    );
    const isObjStm =
      /\/ObjStm(?![A-Za-z0-9])/.test(dictText) &&
      /\/FlateDecode(?![A-Za-z0-9])/.test(dictText);

    if (isObjStm) {
      streamCount++;
      if (streamCount <= MAX_OBJSTM_STREAMS) {
        const [dataStart, dataEnd] = trimStreamBoundary(
          bytes,
          streamPos + STREAM_MARKER.length,
          endStreamPos
        );
        streams.push(bytes.subarray(dataStart, dataEnd));
      }
    }

    searchFrom = endStreamPos + ENDSTREAM_MARKER.length;
    segmentStart = searchFrom;
  }

  return { streams, totalFound: streamCount };
}

async function inflateBytes(data, maxBytes) {
  if (typeof DecompressionStream === 'undefined') {
    return { ok: false, tooLarge: false };
  }
  let writer;
  try {
    const ds = new DecompressionStream('deflate');
    writer = ds.writable.getWriter();
    const writePromise = writer
      .write(data)
      .then(() => writer.close())
      .catch(() => {});
    const reader = ds.readable.getReader();
    const chunks = [];
    let total = 0;
    let tooLarge = false;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        tooLarge = true;
        try {
          await reader.cancel();
        } catch {
          // Ignore cancel errors.
        }
        break;
      }
      chunks.push(value);
    }
    await writePromise;

    if (tooLarge) return { ok: false, tooLarge: true };

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return { ok: true, bytes: merged };
  } catch {
    try {
      if (writer) await writer.abort().catch(() => {});
    } catch {
      // Ignore abort errors.
    }
    return { ok: false, tooLarge: false };
  }
}

export async function scanPdfBuffer(input) {
  const bytes = toUint8Array(input);

  if (bytes.length > MAX_SCAN_BYTES) {
    const headerPrefix = latin1Decoder
      .decode(bytes.subarray(0, Math.min(32, bytes.length)));
    const headerMatch = /^%PDF-(\d\.\d)/.exec(headerPrefix);
    const validPdf = headerPrefix.startsWith('%PDF-');
    return {
      validPdf,
      byteLength: bytes.length,
      pdfVersion: validPdf && headerMatch ? headerMatch[1] : null,
      revisionsCount: 0,
      infoFields: {},
      markers: emptyMarkers(),
      encrypted: false,
      compressedObjectStreamsFound: false,
      partialScan: false,
      tooLarge: true,
      totalRiskCount: 0,
    };
  }

  const text = latin1Decoder.decode(bytes);
  const headerMatch = /^%PDF-(\d\.\d)/.exec(text.slice(0, 32));
  const validPdf = text.startsWith('%PDF-');

  if (!validPdf) {
    return {
      validPdf: false,
      byteLength: bytes.length,
      pdfVersion: null,
      revisionsCount: 0,
      infoFields: {},
      markers: emptyMarkers(),
      encrypted: false,
      compressedObjectStreamsFound: false,
      partialScan: false,
      tooLarge: false,
      totalRiskCount: 0,
    };
  }

  const revisionsCount = countOccurrences(text, '%%EOF');
  const infoFields = extractInfoFields(text);

  const markers = {};
  for (const [key, pattern] of MARKER_PATTERNS) {
    markers[key] = pattern.test(text);
  }

  // Native /ObjStm decompression (FlateDecode) with strict zip-bomb limits.
  const { streams, totalFound } = findObjStmStreams(bytes);
  const compressedObjectStreamsFound = totalFound > 0;
  let partialScan = totalFound > MAX_OBJSTM_STREAMS;
  let totalInflated = 0;

  for (const streamBytes of streams) {
    const remaining = MAX_TOTAL_OBJSTM_BYTES - totalInflated;
    if (remaining <= 0) {
      partialScan = true;
      break;
    }
    const cap = Math.min(MAX_SINGLE_OBJSTM_BYTES, remaining);
    const inflated = await inflateBytes(streamBytes, cap);
    if (!inflated.ok) {
      partialScan = true;
      continue;
    }
    totalInflated += inflated.bytes.byteLength;
    const streamText = latin1Decoder.decode(inflated.bytes);
    extractInfoFields(streamText, infoFields);
    for (const [key, pattern] of MARKER_PATTERNS) {
      if (!markers[key] && pattern.test(streamText)) markers[key] = true;
    }
  }

  let markerHitCount = 0;
  for (const [key] of MARKER_KEYS) {
    if (key !== 'encrypted' && markers[key]) markerHitCount++;
  }

  const infoFieldCount = Object.keys(infoFields).length;
  const revisionRisk = revisionsCount > 1 ? 1 : 0;
  const totalRiskCount = infoFieldCount + markerHitCount + revisionRisk;

  return {
    validPdf: true,
    byteLength: bytes.length,
    pdfVersion: headerMatch ? headerMatch[1] : null,
    revisionsCount,
    infoFields,
    markers,
    encrypted: Boolean(markers.encrypted),
    compressedObjectStreamsFound,
    partialScan,
    tooLarge: false,
    totalRiskCount,
  };
}
