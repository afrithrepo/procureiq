import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.csv', '.xlsx']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'text/csv',
  'application/csv',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
]);

export interface ParsedUploadPayload {
  kind: 'multimodal' | 'text';
  mimeType: string;
  base64Data?: string;
  textContent?: string;
  previewText?: string;
}

export function validateUploadFile(fileName: string, mimeType: string, sizeBytes: number): void {
  const lowerName = fileName.toLowerCase();
  const dotIdx = lowerName.lastIndexOf('.');
  const ext = dotIdx >= 0 ? lowerName.slice(dotIdx) : '';

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new Error(`Unsupported file extension "${ext || 'none'}". Allowed: PDF, PNG, JPG, CSV, XLSX.`);
  }
  if (mimeType && !ALLOWED_MIME_TYPES.has(mimeType)) {
    // Allow generic octet-stream only if extension matched strictly
    if (mimeType !== 'application/octet-stream') {
      throw new Error(`Unsupported file MIME type "${mimeType}".`);
    }
  }
  if (sizeBytes <= 0) {
    throw new Error('Uploaded file is empty.');
  }
  if (sizeBytes > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed size of 15 MB.');
  }
}

export function parseUploadedDocument(
  fileName: string,
  mimeType: string,
  buffer: Buffer
): ParsedUploadPayload {
  const lower = fileName.toLowerCase();

  if (lower.endsWith('.csv')) {
    const rawCsv = buffer.toString('utf8');
    const parsed = Papa.parse<Record<string, unknown>>(rawCsv, {
      header: true,
      skipEmptyLines: true,
    });
    const rows = parsed.data.slice(0, 200);
    const serialized = JSON.stringify(rows, null, 2).slice(0, 45000);
    return {
      kind: 'text',
      mimeType: 'text/csv',
      textContent: serialized,
      previewText: rawCsv.slice(0, 6000),
    };
  }

  if (lower.endsWith('.xlsx')) {
    const wb = XLSX.read(buffer, { type: 'buffer' });
    const sheetsSummary: Record<string, unknown[]> = {};
    for (const sheetName of wb.SheetNames.slice(0, 5)) {
      const ws = wb.Sheets[sheetName];
      sheetsSummary[sheetName] = XLSX.utils.sheet_to_json(ws, { defval: '' }).slice(0, 200);
    }
    const serialized = JSON.stringify(sheetsSummary, null, 2).slice(0, 45000);
    return {
      kind: 'text',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      textContent: serialized,
      previewText: serialized.slice(0, 6000),
    };
  }

  const normalizedMime = lower.endsWith('.pdf')
    ? 'application/pdf'
    : lower.endsWith('.png')
      ? 'image/png'
      : 'image/jpeg';

  return {
    kind: 'multimodal',
    mimeType: normalizedMime,
    base64Data: buffer.toString('base64'),
  };
}
