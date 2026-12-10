export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exponent = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const value = bytes / Math.pow(1024, exponent);
  const decimals = exponent === 0 ? 0 : value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return `${value.toFixed(decimals)} ${units[exponent]}`;
}

export function getFileExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const lastDot = trimmed.lastIndexOf('.');
  if (lastDot <= 0 || lastDot === trimmed.length - 1) {
    return 'FILE';
  }
  const ext = trimmed.slice(lastDot + 1).toUpperCase();
  return ext.length <= 8 ? ext : ext.slice(0, 8);
}

export function getFileTypeLabel(mimeType: string, fileName: string): string {
  const ext = getFileExtension(fileName);
  if (mimeType) {
    if (mimeType.startsWith('image/')) return 'Image';
    if (mimeType.startsWith('video/')) return 'Video';
    if (mimeType.startsWith('audio/')) return 'Audio';
    if (mimeType === 'application/pdf') return 'PDF Document';
    if (
      mimeType.includes('zip') ||
      mimeType.includes('archive') ||
      mimeType.includes('compressed') ||
      mimeType.includes('tar') ||
      mimeType.includes('gzip')
    ) {
      return 'Archive';
    }
    if (
      mimeType.includes('spreadsheet') ||
      mimeType.includes('excel') ||
      mimeType === 'text/csv'
    ) {
      return 'Spreadsheet';
    }
    if (
      mimeType.includes('json') ||
      mimeType.includes('javascript') ||
      mimeType.includes('typescript') ||
      mimeType.includes('xml')
    ) {
      return 'Code';
    }
    if (mimeType.startsWith('text/')) return 'Text';
  }
  if (ext !== 'FILE') {
    return `${ext} File`;
  }
  return 'Binary File';
}

export function formatTransferSpeed(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return '0 B/s';
  return `${formatFileSize(bytesPerSecond)}/s`;
}

export function normalizeTransferCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  if (cleaned.length <= 4) return cleaned;
  return `${cleaned.slice(0, 4)}-${cleaned.slice(4)}`;
}

export function stripTransferCode(formatted: string): string {
  return formatted.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
}

export function isValidTransferCode(formatted: string): boolean {
  const cleaned = stripTransferCode(formatted);
  return cleaned.length === 8;
}
