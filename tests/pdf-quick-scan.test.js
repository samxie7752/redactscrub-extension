import { deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { MAX_SCAN_BYTES, scanPdfBuffer } from '../src/core/pdf-quick-scan.js';

const encode = (text) => new TextEncoder().encode(text);

function buildObjStmPdf(compressedBytes) {
  return Buffer.concat([
    Buffer.from(
      `%PDF-1.5\n1 0 obj << /Type /ObjStm /Filter /FlateDecode /Length ${compressedBytes.length} >>\nstream\n`,
      'latin1'
    ),
    Buffer.from(compressedBytes),
    Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
  ]);
}

describe('pdf-quick-scan', () => {
  it('detects revisions, /Info fields, XMP, annotations, and OCG layers in a synthetic dirty PDF', async () => {
    const dirty = [
      '%PDF-1.7',
      '1 0 obj << /Author (Alice) /Title (Secret Deal) >> endobj',
      '2 0 obj << /Metadata 3 0 R /Annots [4 0 R] /OCProperties << /OCGs [5 0 R] >> >> endobj',
      '%%EOF',
      '6 0 obj << /Producer (Acme) >> endobj',
      '%%EOF',
    ].join('\n');

    const result = await scanPdfBuffer(encode(dirty));
    expect(result.validPdf).toBe(true);
    expect(result.pdfVersion).toBe('1.7');
    expect(result.revisionsCount).toBe(2);
    expect(result.infoFields).toEqual({
      Author: 'Alice',
      Title: 'Secret Deal',
      Producer: 'Acme',
    });
    expect(result.markers.xmpMetadata).toBe(true);
    expect(result.markers.annotations).toBe(true);
    expect(result.markers.optionalContent).toBe(true);
    expect(result.markers.encrypted).toBe(false);
    expect(result.compressedObjectStreamsFound).toBe(false);
    expect(result.partialScan).toBe(false);
    expect(result.tooLarge).toBe(false);
    // 3 info fields + 3 markers (Metadata, Annots, OCProperties) + 1 revision risk
    expect(result.totalRiskCount).toBe(7);
  });

  it('marks hex-encoded info values as (encoded) and accepts ArrayBuffer input', async () => {
    const hexPdf = '%PDF-1.4\n<< /Author <416C696365> >>\n%%EOF';
    const bytes = encode(hexPdf);
    const result = await scanPdfBuffer(bytes.buffer);
    expect(result.validPdf).toBe(true);
    expect(result.infoFields.Author).toBe('(encoded)');
    expect(result.totalRiskCount).toBe(1);
  });

  it('returns zero risks for a clean single-revision PDF without metadata markers', async () => {
    const clean = '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n%%EOF';
    const result = await scanPdfBuffer(encode(clean));
    expect(result.validPdf).toBe(true);
    expect(result.revisionsCount).toBe(1);
    expect(result.infoFields).toEqual({});
    expect(result.totalRiskCount).toBe(0);
    expect(Object.values(result.markers).every((v) => v === false)).toBe(true);
  });

  it('excludes /Encrypt from totalRiskCount but reports encrypted=true', async () => {
    const encrypted = '%PDF-1.6\n<< /Encrypt 9 0 R >>\n%%EOF';
    const result = await scanPdfBuffer(encode(encrypted));
    expect(result.validPdf).toBe(true);
    expect(result.encrypted).toBe(true);
    expect(result.markers.encrypted).toBe(true);
    expect(result.totalRiskCount).toBe(0);
  });

  it('rejects non-PDF input', async () => {
    const result = await scanPdfBuffer(encode('hello world, not a pdf'));
    expect(result.validPdf).toBe(false);
    expect(result.totalRiskCount).toBe(0);
    expect(result.revisionsCount).toBe(0);
  });

  it('inflates FlateDecode /ObjStm streams and detects compressed /Info fields and markers', async () => {
    const payload =
      '1 0 obj << /Author (HiddenCompressedAuthor) /Annots [1 0 R] >>';
    const compressed = deflateSync(Buffer.from(payload, 'latin1'));
    const result = await scanPdfBuffer(buildObjStmPdf(compressed));
    expect(result.validPdf).toBe(true);
    expect(result.infoFields.Author).toBe('HiddenCompressedAuthor');
    expect(result.markers.annotations).toBe(true);
    expect(result.compressedObjectStreamsFound).toBe(true);
    expect(result.partialScan).toBe(false);
    expect(result.totalRiskCount).toBeGreaterThanOrEqual(2);
  });

  it('handles corrupted /ObjStm streams without throwing and flags partialScan', async () => {
    const result = await scanPdfBuffer(
      buildObjStmPdf(Buffer.from('not-a-valid-zlib-stream', 'latin1'))
    );
    expect(result.validPdf).toBe(true);
    expect(result.compressedObjectStreamsFound).toBe(true);
    expect(result.partialScan).toBe(true);
  });

  it('short-circuits PDFs larger than 25 MB without decoding the full buffer', async () => {
    const huge = new Uint8Array(MAX_SCAN_BYTES + 16);
    huge.set(encode('%PDF-1.7'));
    const result = await scanPdfBuffer(huge);
    expect(result.tooLarge).toBe(true);
    expect(result.validPdf).toBe(true);
    expect(result.totalRiskCount).toBe(0);
    expect(result.revisionsCount).toBe(0);
    expect(result.infoFields).toEqual({});
    expect(result.compressedObjectStreamsFound).toBe(false);
    expect(result.partialScan).toBe(false);
    expect(result.byteLength).toBe(MAX_SCAN_BYTES + 16);
  });
});
