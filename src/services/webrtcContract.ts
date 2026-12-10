export function checkBrowserWebRTCSupport(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return (
    typeof window.RTCPeerConnection !== 'undefined' &&
    typeof window.RTCDataChannel !== 'undefined'
  );
}
