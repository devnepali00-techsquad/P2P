export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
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

export function formatEta(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) {
    return 'Calculating...';
  }
  if (seconds <= 0.5) {
    return '< 1s remaining';
  }
  const rounded = Math.ceil(seconds);
  if (rounded < 60) {
    return `${rounded}s remaining`;
  }
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  if (mins < 60) {
    return secs > 0 ? `${mins}m ${secs}s remaining` : `${mins}m remaining`;
  }
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hrs}h ${remMins}m remaining` : `${hrs}h remaining`;
}

export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0.0s';
  if (ms < 1000) return `${Math.max(100, Math.round(ms))} ms`;
  const totalSeconds = ms / 1000;
  if (totalSeconds < 60) {
    return `${totalSeconds.toFixed(1)}s`;
  }
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.round(totalSeconds % 60);
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

export function formatCountdown(msRemaining: number): string {
  if (!Number.isFinite(msRemaining) || msRemaining <= 0) return '00:00';
  const totalSeconds = Math.ceil(msRemaining / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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

export function extractTransferCodeFromInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  try {
    const url = new URL(trimmed);
    const paramCode = url.searchParams.get('code');
    if (paramCode) {
      return normalizeTransferCode(paramCode);
    }
    const hashMatch = url.hash.match(/code=([A-Za-z0-9-]+)/i);
    if (hashMatch?.[1]) {
      return normalizeTransferCode(hashMatch[1]);
    }
  } catch {
    // Check if raw string embeds ?code=XXXX
    const inlineMatch = trimmed.match(/[?&]code=([A-Za-z0-9-]+)/i);
    if (inlineMatch?.[1]) {
      return normalizeTransferCode(inlineMatch[1]);
    }
  }

  return normalizeTransferCode(trimmed);
}

export function isPreviewableFile(mimeType: string, fileName: string): 'image' | 'video' | 'audio' | 'text' | null {
  const ext = getFileExtension(fileName);
  if (mimeType.startsWith('image/') || ['PNG', 'JPG', 'JPEG', 'WEBP', 'GIF', 'SVG', 'BMP', 'AVIF'].includes(ext)) {
    return 'image';
  }
  if (mimeType.startsWith('video/') || ['MP4', 'WEBM', 'MOV'].includes(ext)) {
    return 'video';
  }
  if (mimeType.startsWith('audio/') || ['MP3', 'WAV', 'OGG', 'M4A', 'AAC'].includes(ext)) {
    return 'audio';
  }
  if (
    mimeType.startsWith('text/') ||
    mimeType.includes('json') ||
    mimeType.includes('xml') ||
    mimeType.includes('javascript') ||
    ['TXT', 'MD', 'CSV', 'JSON', 'TS', 'TSX', 'JS', 'JSX', 'HTML', 'CSS', 'XML', 'YAML', 'YML', 'LOG'].includes(ext)
  ) {
    return 'text';
  }
  return null;
}
