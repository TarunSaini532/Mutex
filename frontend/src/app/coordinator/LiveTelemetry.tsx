'use client';
export default function LiveTelemetry({ driveId }: { driveId: string }) {
  return (
    <div className="p-6 bg-zinc-900 border border-zinc-800 rounded-lg">
      <h2 className="text-xl font-bold text-white mb-4">Live Telemetry</h2>
      <p className="text-zinc-500 font-mono text-sm">Real-time statistics for drive {driveId.substring(0,8)}... will appear here.</p>
    </div>
  );
}
