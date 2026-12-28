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

function toUint8Array(input) {
  if (input instanceof Uint8Array) return input;
  if (input instanceof ArrayBuffer) return new Uint8Array(input);
  if (ArrayBuffer.isView(input)) {
    return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
  }
  return new Uint8Array(0);
}

function decodeLatin1(bytes) {
  const chunkSize = 0x8000;
  let out = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    out += String.fromCharCode.apply(null, chunk);
  }
  return out;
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

function extractInfoFields(text) {
  const infoFields = {};
  for (const key of INFO_KEYS) {
    const literalRe = new RegExp(`/${key}\\s*\\(([^()\\r\\n]{0,300})\\)`);
    const literalMatch = literalRe.exec(text);
    if (literalMatch) {
      const value = sanitizeValue(literalMatch[1]);
      if (value.length > 0) infoFields[key] = value;
      continue;
    }
    const hexRe = new RegExp(`/${key}\\s*<([0-9A-Fa-f\\s]{2,600})>`);
    if (hexRe.test(text)) {
      infoFields[key] = '(encoded)';
    }
  }
  return infoFields;
}

export function scanPdfBuffer(input) {
  const bytes = toUint8Array(input);
  const text = decodeLatin1(bytes);

  const headerMatch = /^%PDF-(\d\.\d)/.exec(text.slice(0, 32));
  const validPdf = text.startsWith('%PDF-');

  if (!validPdf) {
    return {
      validPdf: false,
      byteLength: bytes.length,
      pdfVersion: null,
      revisionsCount: 0,
      infoFields: {},
      markers: Object.fromEntries(MARKER_KEYS.map(([key]) => [key, false])),
      encrypted: false,
      totalRiskCount: 0,
    };
  }

  const revisionsCount = countOccurrences(text, '%%EOF');
  const infoFields = extractInfoFields(text);

  const markers = {};
  let markerHitCount = 0;
  for (const [key, pattern] of MARKER_PATTERNS) {
    const hit = pattern.test(text);
    markers[key] = hit;
    if (hit && key !== 'encrypted') markerHitCount++;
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
    totalRiskCount,
  };
}
