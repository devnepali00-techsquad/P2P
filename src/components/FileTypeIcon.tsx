import {
  File as FileIcon,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
} from 'lucide-react';

interface FileTypeIconProps {
  mimeType: string;
  extension: string;
  className?: string;
}

const IMAGE_EXTS = new Set(['PNG', 'JPG', 'JPEG', 'WEBP', 'GIF', 'SVG', 'AVIF', 'HEIC']);
const VIDEO_EXTS = new Set(['MP4', 'MOV', 'WEBM', 'MKV', 'AVI']);
const AUDIO_EXTS = new Set(['MP3', 'WAV', 'FLAC', 'AAC', 'OGG', 'M4A']);
const ARCHIVE_EXTS = new Set(['ZIP', 'RAR', '7Z', 'TAR', 'GZ', 'DMG']);
const SHEET_EXTS = new Set(['CSV', 'XLS', 'XLSX', 'ODS']);
const CODE_EXTS = new Set(['TS', 'TSX', 'JS', 'JSX', 'JSON', 'HTML', 'CSS', 'PY', 'GO', 'RS', 'MD']);
const DOC_EXTS = new Set(['PDF', 'DOC', 'DOCX', 'TXT', 'RTF']);

export function FileTypeIcon({ mimeType, extension, className = 'h-4 w-4' }: FileTypeIconProps) {
  const ext = extension.toUpperCase();

  if (mimeType.startsWith('image/') || IMAGE_EXTS.has(ext)) {
    return <FileImage className={className} strokeWidth={1.8} />;
  }
  if (mimeType.startsWith('video/') || VIDEO_EXTS.has(ext)) {
    return <FileVideo className={className} strokeWidth={1.8} />;
  }
  if (mimeType.startsWith('audio/') || AUDIO_EXTS.has(ext)) {
    return <FileAudio className={className} strokeWidth={1.8} />;
  }
  if (
    mimeType.includes('zip') ||
    mimeType.includes('archive') ||
    mimeType.includes('compressed') ||
    ARCHIVE_EXTS.has(ext)
  ) {
    return <FileArchive className={className} strokeWidth={1.8} />;
  }
  if (mimeType.includes('spreadsheet') || mimeType.includes('excel') || SHEET_EXTS.has(ext)) {
    return <FileSpreadsheet className={className} strokeWidth={1.8} />;
  }
  if (mimeType.includes('json') || mimeType.includes('javascript') || CODE_EXTS.has(ext)) {
    return <FileCode2 className={className} strokeWidth={1.8} />;
  }
  if (mimeType === 'application/pdf' || mimeType.startsWith('text/') || DOC_EXTS.has(ext)) {
    return <FileText className={className} strokeWidth={1.8} />;
  }

  return <FileIcon className={className} strokeWidth={1.8} />;
}
