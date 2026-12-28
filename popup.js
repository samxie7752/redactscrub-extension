import { scanPdfBuffer } from './src/core/pdf-quick-scan.js';
import { validatePiiCandidate } from './src/core/pii-check.js';

const $ = (id) => document.getElementById(id);

// ---------- Lightweight i18n (falls back to static English HTML) ----------
function applyI18n() {
  if (
    typeof chrome === 'undefined' ||
    !chrome.i18n ||
    typeof chrome.i18n.getMessage !== 'function'
  ) {
    return;
  }
  const getMessage = (key) => {
    try {
      return chrome.i18n.getMessage(key) || '';
    } catch (_) {
      return '';
    }
  };
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const msg = getMessage(el.dataset.i18n);
    if (msg) el.textContent = msg;
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const msg = getMessage(el.dataset.i18nPlaceholder);
    if (msg) el.setAttribute('placeholder', msg);
  });
}

applyI18n();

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
const encryptedWarning = $('encrypted-warning');
const tooLargeWarning = $('too-large-warning');
const partialWarning = $('partial-warning');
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
    encryptedWarning.classList.add('hidden');
    tooLargeWarning.classList.add('hidden');
    partialWarning.classList.add('hidden');
    infoList.textContent = '';
    infoEmpty.classList.remove('hidden');
    infoEmpty.textContent = 'File does not start with %PDF-.';
    markerList.textContent = '';
    markerEmpty.classList.add('hidden');
    return;
  }

  if (result.tooLarge) {
    riskBadge.textContent = 'File > 25 MB';
    riskBadge.classList.add('is-risky');
    scanMeta.textContent = `${fileName} · ${result.byteLength} B · PDF ${result.pdfVersion ?? '?'}`;
    revisionCount.textContent = '—';
    tooLargeWarning.classList.remove('hidden');
    encryptedWarning.classList.add('hidden');
    partialWarning.classList.add('hidden');
    ocgWarning.classList.add('hidden');
    infoList.textContent = '';
    infoEmpty.classList.remove('hidden');
    infoEmpty.textContent = 'No plain /Info metadata fields found.';
    markerList.textContent = '';
    const noneLi = document.createElement('li');
    noneLi.className = 'is-safe';
    noneLi.textContent = 'Heuristic check: none found';
    markerList.append(noneLi);
    markerEmpty.classList.add('hidden');
    return;
  }

  const risky = result.totalRiskCount > 0;
  if (result.encrypted) {
    riskBadge.textContent = 'Encrypted · Cannot Inspect';
    riskBadge.classList.add('is-risky');
  } else if (result.partialScan) {
    riskBadge.textContent =
      result.totalRiskCount === 0
        ? 'Partial scan · /ObjStm'
        : `${result.totalRiskCount} risk${result.totalRiskCount === 1 ? '' : 's'} + partial`;
    riskBadge.classList.add('is-risky');
  } else if (risky) {
    riskBadge.textContent = `${result.totalRiskCount} risk${result.totalRiskCount === 1 ? '' : 's'}`;
    riskBadge.classList.add('is-risky');
  } else {
    riskBadge.textContent = '0 obvious risks';
    riskBadge.classList.remove('is-risky');
  }

  scanMeta.textContent = `${fileName} · ${result.byteLength} B · PDF ${result.pdfVersion ?? '?'} · rev ${result.revisionsCount}`;
  revisionCount.textContent = String(result.revisionsCount);

  tooLargeWarning.classList.add('hidden');
  encryptedWarning.classList.toggle('hidden', !result.encrypted);
  partialWarning.classList.toggle('hidden', !result.partialScan);
  ocgWarning.classList.toggle(
    'hidden',
    !result.markers.optionalContent || result.encrypted
  );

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
  markerEmpty.classList.add('hidden');
  for (const [key] of hits) {
    const li = document.createElement('li');
    li.textContent = MARKER_LABELS[key] || key;
    markerList.append(li);
  }
  if (hits.length === 0) {
    const li = document.createElement('li');
    li.className = 'is-safe';
    li.textContent = 'Heuristic check: none found';
    markerList.append(li);
  }
}

async function handleFile(file) {
  if (!file) return;
  try {
    const buffer = await file.arrayBuffer();
    const result = await scanPdfBuffer(buffer);
    renderScan(result, file.name || 'document.pdf');
  } catch (_) {
    scanEmpty.classList.remove('hidden');
    scanEmpty.textContent = 'Could not read this file into popup memory.';
  }
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files && fileInput.files[0];
  try {
    await handleFile(file);
  } finally {
    fileInput.value = '';
  }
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
