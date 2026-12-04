import React from 'react';
import { MapPin, Navigation, Trash2, WifiOff } from 'lucide-react';
import { MAP_STYLES, SavedRegion, formatBytes } from '../lib/tileStore';

interface SavedRegionsPanelProps {
  regions: SavedRegion[];
  simulatedOffline: boolean;
  isBrowserOnline: boolean;
  onToggleSimulatedOffline: () => void;
  onFlyToRegion: (region: SavedRegion) => void;
  onDeleteRegion: (regionId: string) => void;
  onGoToDownload: () => void;
}

export const SavedRegionsPanel: React.FC<SavedRegionsPanelProps> = ({
  regions,
  simulatedOffline,
  isBrowserOnline,
  onToggleSimulatedOffline,
  onFlyToRegion,
  onDeleteRegion,
  onGoToDownload,
}) => {
  return (
    <div className="space-y-5">
      {/* Offline Test Toggle */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <WifiOff className="w-4 h-4 text-slate-700 shrink-0" />
              <span>Test Offline Mode</span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Blocks all map network requests and loads strictly from downloaded
              storage.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={simulatedOffline}
            aria-label="Toggle simulated offline mode"
            onClick={onToggleSimulatedOffline}
            className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              simulatedOffline ? 'bg-amber-600' : 'bg-slate-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
                simulatedOffline ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
        {!isBrowserOnline && (
          <p className="mt-2 text-xs font-medium text-amber-800">
            Device network is disconnected — map is running from offline storage.
          </p>
        )}
      </div>

      {/* Saved Regions List */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Downloaded Areas
          </h3>
          <span className="text-xs font-mono text-slate-500">
            {regions.length} {regions.length === 1 ? 'region' : 'regions'}
          </span>
        </div>

        {regions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
            <MapPin className="w-7 h-7 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-slate-800">
              No Offline Maps Downloaded
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-[24ch] mx-auto">
              Download a region while connected so it stays visible when you
              lose signal.
            </p>
            <button
              type="button"
              onClick={onGoToDownload}
              className="mt-4 min-h-[44px] px-4 rounded-xl bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 transition"
            >
              Download Your First Area
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white overflow-hidden">
            {regions.map((region) => (
              <li key={region.id} className="p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-sm font-semibold text-slate-900 truncate">
                      {region.name}
                    </h4>
                    <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                      <span>{MAP_STYLES[region.styleId].label}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        Z{region.minZoom}–{region.maxZoom}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {region.tileCount.toLocaleString()} tiles
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">
                        {formatBytes(region.totalBytes)}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onFlyToRegion(region)}
                    className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 transition"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    View on Map
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteRegion(region.id)}
                    aria-label={`Delete ${region.name}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50 transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
