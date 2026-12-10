import {
  Laptop,
  Radio,
  Smartphone,
  Tablet,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  DeviceCategory,
  PeerDeviceInfo,
  PeerStatusSnapshot,
} from '../types/transfer';

interface DeviceStatusPanelProps {
  diagnostics: PeerStatusSnapshot;
  localRole: 'sender' | 'receiver';
  senderStatusText: string;
  receiverStatusText: string;
}

function DeviceCategoryIcon({ category }: { category: DeviceCategory }) {
  if (category === 'mobile') {
    return <Smartphone className="h-4 w-4" strokeWidth={1.8} />;
  }
  if (category === 'tablet') {
    return <Tablet className="h-4 w-4" strokeWidth={1.8} />;
  }
  return <Laptop className="h-4 w-4" strokeWidth={1.8} />;
}

function DeviceSlot({
  roleLabel,
  device,
  statusText,
  isConnectedPeer,
}: {
  roleLabel: string;
  device: PeerDeviceInfo | null;
  statusText: string;
  isConnectedPeer: boolean;
}) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-2.5">
      <span
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ${
          isConnectedPeer
            ? 'border-[#635BFF]/30 bg-[#635BFF]/10 text-[#635BFF] dark:border-[#8B80FF]/30 dark:bg-[#8B80FF]/15 dark:text-[#8B80FF]'
            : 'border-[#E5E7EB] bg-[#F8FAFC] text-[#64748B] dark:border-[#27272A] dark:bg-[#09090B] dark:text-[#A1A1AA]'
        }`}
      >
        <DeviceCategoryIcon category={device?.category ?? 'desktop'} />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-[#64748B] dark:text-[#A1A1AA]">
            {roleLabel}
          </span>
          <AnimatePresence mode="wait">
            <motion.span
              key={statusText}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -2 }}
              transition={{ duration: 0.14 }}
              className={`text-[11px] font-medium whitespace-nowrap ${
                isConnectedPeer
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-[#64748B] dark:text-[#A1A1AA]'
              }`}
            >
              {statusText}
            </motion.span>
          </AnimatePresence>
        </div>
        <p className="mt-0.5 truncate text-xs font-medium text-[#111827] dark:text-[#FAFAFA]">
          {device ? device.label : 'Waiting to pair'}
        </p>
      </div>
    </div>
  );
}

export function DeviceStatusPanel({
  diagnostics,
  localRole,
  senderStatusText,
  receiverStatusText,
}: DeviceStatusPanelProps) {
  const signalingLabel =
    diagnostics.signalingState === 'connected'
      ? 'Signaling connected'
      : diagnostics.signalingState === 'connecting'
        ? 'Connecting signaling'
        : diagnostics.signalingState === 'expired'
          ? 'Session expired'
          : diagnostics.signalingState === 'error'
            ? 'Signaling interrupted'
            : 'Signaling standby';

  const channelLabel =
    diagnostics.peerChannelState === 'streaming'
      ? 'Direct DataChannel streaming'
      : diagnostics.peerChannelState === 'connected'
        ? 'Direct P2P channel ready'
        : diagnostics.peerChannelState === 'negotiating'
          ? 'Negotiating ICE/SDP'
          : diagnostics.peerChannelState === 'failed'
            ? 'Peer channel failed'
            : diagnostics.peerChannelState === 'closed'
              ? 'Peer channel closed'
              : 'Direct channel standby';

  return (
    <div className="space-y-2.5">
      <AnimatePresence>
        {!diagnostics.networkOnline && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16 }}
            role="alert"
            className="flex items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/[0.06] px-3 py-2 text-xs text-red-700 dark:border-red-400/30 dark:bg-red-400/[0.08] dark:text-red-300"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
            <span>Network offline. Check your connection to continue signaling or peer transfer.</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Unified hairline-divided device strip (avoids floating nested card clutter) */}
      <div className="grid grid-cols-1 divide-y divide-[#E5E7EB] overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#FFFFFF] sm:grid-cols-2 sm:divide-x sm:divide-y-0 dark:divide-[#27272A] dark:border-[#27272A] dark:bg-[#18181B]">
        <DeviceSlot
          roleLabel={localRole === 'sender' ? 'Sender (You)' : 'Sender Device'}
          device={diagnostics.senderDevice}
          statusText={senderStatusText}
          isConnectedPeer={
            Boolean(diagnostics.senderDevice) &&
            senderStatusText !== 'Disconnected' &&
            senderStatusText !== 'Expired' &&
            senderStatusText !== 'Stopped'
          }
        />
        <DeviceSlot
          roleLabel={localRole === 'receiver' ? 'Receiver (You)' : 'Receiver Device'}
          device={diagnostics.receiverDevice}
          statusText={receiverStatusText}
          isConnectedPeer={
            Boolean(diagnostics.receiverDevice) &&
            receiverStatusText !== 'Waiting' &&
            receiverStatusText !== 'Disconnected' &&
            receiverStatusText !== 'Expired' &&
            receiverStatusText !== 'Stopped'
          }
        />
      </div>

      {/* Quiet Connection Telemetry Line */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-0.5 text-[11px] text-[#64748B] dark:text-[#A1A1AA]">
        <span className="inline-flex items-center gap-1.5">
          <Radio
            className={`h-3 w-3 shrink-0 ${
              diagnostics.signalingState === 'connected'
                ? 'text-emerald-600 dark:text-emerald-400'
                : diagnostics.signalingState === 'error' || diagnostics.signalingState === 'expired'
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-[#64748B] dark:text-[#A1A1AA]'
            }`}
            strokeWidth={2}
          />
          <span>{signalingLabel}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Wifi
            className={`h-3 w-3 shrink-0 ${
              diagnostics.peerChannelState === 'connected' ||
              diagnostics.peerChannelState === 'streaming'
                ? 'text-[#635BFF] dark:text-[#8B80FF]'
                : diagnostics.peerChannelState === 'failed'
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-[#64748B] dark:text-[#A1A1AA]'
            }`}
            strokeWidth={2}
          />
          <span>{channelLabel}</span>
        </span>
      </div>
    </div>
  );
}
