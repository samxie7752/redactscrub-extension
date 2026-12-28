import { scanPdfBuffer } from './src/core/pdf-quick-scan.js';
import { validatePiiCandidate } from './src/core/pii-check.js';

const $ = (id) => document.getElementById(id);

// ---------- Tabs ----------
const tabs = [
  { button: $('tab-btn-scan'), panel: $('panel-scan') },
  { button: $('tab-btn-pii'), panel: $('panel-pii') },
];

function activateTab(index) {
  tabs.forEach((tab, i) => {
    const active = i === index;
    tab.button.classList.toggle('is-active', active);
    tab.button.setAttribute('aria-selected', active ? 'true' : 'false');
    tab.panel.classList.toggle('hidden', !active);
  });
}

tabs.forEach((tab, i) => {
  tab.button.addEventListener('click', () => activateTab(i));
});

// ---------- PDF quick scan ----------
const dropzone = $('dropzone');
const fileInput = $('file-input');
const scanEmpty = $('scan-empty');
const scanResults = $('scan-results');
const riskBadge = $('risk-badge');
const scanMeta = $('scan-meta');
const revisionCount = $('revision-count');
const ocgWarning = $('ocg-warning');
const infoList = $('info-list');
const infoEmpty = $('info-empty');
const markerList = $('marker-list');
const markerEmpty = $('marker-empty');

const MARKER_LABELS = {
  xmpMetadata: 'XMP /Metadata',
  annotations: '/Annots',
  formFields: '/AcroForm',
  outlines: '/Outlines',
  thumbnails: '/Thumb',
  attachments: '/EmbeddedFiles',
  javascript: '/JavaScript',
  optionalContent: '/OCProperties',
  pieceInfo: '/PieceInfo',
  encrypted: '/Encrypt',
};

function renderScan(result, fileName) {
  scanEmpty.classList.add('hidden');
  scanResults.classList.remove('hidden');

  if (!result.validPdf) {
    riskBadge.textContent = 'Not a PDF';
    riskBadge.classList.add('is-risky');
    scanMeta.textContent = `${fileName} · ${result.byteLength} B`;
    revisionCount.textContent = '—';
    ocgWarning.classList.add('hidden');
    infoList.textContent = '';
    infoEmpty.classList.remove('hidden');
    infoEmpty.textContent = 'File does not start with %PDF-.';
    markerList.textContent = '';
    markerEmpty.classList.add('hidden');
    return;
  }

  const risky = result.totalRiskCount > 0;
  riskBadge.textContent = `${result.totalRiskCount} risk${result.totalRiskCount === 1 ? '' : 's'}`;
  riskBadge.classList.toggle('is-risky', risky);
  scanMeta.textContent = `${fileName} · ${result.byteLength} B · PDF ${result.pdfVersion ?? '?'}`;
  revisionCount.textContent = String(result.revisionsCount);

  ocgWarning.classList.toggle('hidden', !result.markers.optionalContent);

  infoList.textContent = '';
  const infoEntries = Object.entries(result.infoFields);
  infoEmpty.classList.toggle('hidden', infoEntries.length > 0);
  if (infoEntries.length === 0) {
    infoEmpty.textContent = 'No plain /Info metadata fields found.';
  }
  for (const [key, value] of infoEntries) {
    const li = document.createElement('li');
    const k = document.createElement('span');
    k.className = 'field-key';
    k.textContent = `/${key}:`;
    const v = document.createElement('span');
    v.textContent = value;
    li.append(k, v);
    infoList.append(li);
  }

  markerList.textContent = '';
  const hits = Object.entries(result.markers).filter(([, hit]) => hit);
  markerEmpty.classList.toggle('hidden', hits.length > 0);
  if (hits.length === 0) {
    markerEmpty.textContent = 'No hidden structure markers found.';
  }
  for (const [key] of hits) {
    const li = document.createElement('li');
    li.textContent = MARKER_LABELS[key] || key;
    markerList.append(li);
  }
  if (hits.length === 0) {
    const li = document.createElement('li');
    li.className = 'is-safe';
    li.textContent = 'Clean';
    markerList.append(li);
  }
}

async function handleFile(file) {
  if (!file) return;
  try {
    const buffer = await file.arrayBuffer();
    const result = scanPdfBuffer(buffer);
    renderScan(result, file.name || 'document.pdf');
  } catch (_) {
    scanEmpty.classList.remove('hidden');
    scanEmpty.textContent = 'Could not read this file into popup memory.';
  }
}

fileInput.addEventListener('change', () => {
  const file = fileInput.files && fileInput.files[0];
  void handleFile(file);
});

dropzone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropzone.classList.add('is-dragover');
});

dropzone.addEventListener('dragleave', () => {
  dropzone.classList.remove('is-dragover');
});

dropzone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropzone.classList.remove('is-dragover');
  const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  void handleFile(file);
});

// ---------- PII quick check ----------
const piiForm = $('pii-form');
const piiInput = $('pii-input');
const piiResult = $('pii-result');
const piiType = $('pii-type');
const piiSummary = $('pii-summary');

function renderPiiResult(raw) {
  const result = validatePiiCandidate(raw);
  piiResult.classList.remove('hidden');
  piiResult.classList.toggle('is-valid', result.valid);
  piiResult.classList.toggle('is-invalid', !result.valid);
  piiType.textContent = result.type;
  piiSummary.textContent = result.summary;
}

piiForm.addEventListener('submit', (e) => {
  e.preventDefault();
  renderPiiResult(piiInput.value);
});
