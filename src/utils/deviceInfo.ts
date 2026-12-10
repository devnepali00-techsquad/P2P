import type { DeviceCategory, PeerDeviceInfo } from '../types/transfer';

export function getLocalDeviceInfo(): PeerDeviceInfo {
  if (typeof navigator === 'undefined') {
    return { label: 'Browser Session', category: 'unknown' };
  }

  const ua = navigator.userAgent || '';

  let os = 'Device';
  if (/iPhone/i.test(ua)) os = 'iPhone';
  else if (/iPad/i.test(ua)) os = 'iPad';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Windows/i.test(ua)) os = 'Windows';
  else if (/CrOS/i.test(ua)) os = 'ChromeOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/OPR\//i.test(ua) || /Opera/i.test(ua)) browser = 'Opera';
  else if (/CriOS\//i.test(ua) || (/Chrome\//i.test(ua) && !/Chromium/i.test(ua))) browser = 'Chrome';
  else if (/FxiOS\//i.test(ua) || /Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';

  let category: DeviceCategory = 'desktop';
  if (/iPad|Tablet/i.test(ua) || (os === 'Android' && !/Mobile/i.test(ua))) {
    category = 'tablet';
  } else if (/iPhone|Mobile|Android/i.test(ua)) {
    category = 'mobile';
  }

  return {
    label: `${browser} · ${os}`.slice(0, 48),
    category,
  };
}
