import React, { useMemo, useRef, useState } from 'react';
import { Download, Loader2, Search, X } from 'lucide-react';
import {
  DownloadProgress,
  GeoBounds,
  MAP_STYLES,
  MapStyleId,
  PlaceSearchResult,
  SavedRegion,
  downloadMapRegion,
  enumerateTilesForBounds,
  formatBytes,
  searchPlaceOnline,
} from '../lib/tileStore';

interface DownloadPanelProps {
  styleId: MapStyleId;
  insetBounds: GeoBounds | null;
  currentZoom: number;
  isOnline: boolean;
  onJumpToPlace: (place: PlaceSearchResult) => void;
  onDownloadComplete: (region: SavedRegion) => void;
}

export const DownloadPanel: React.FC<DownloadPanelProps> = ({
  styleId,
  insetBounds,
  currentZoom,
  isOnline,
  onJumpToPlace,
  onDownloadComplete,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [regionName, setRegionName] = useState('Local Field Map');
  const [minZoom, setMinZoom] = useState(12);
  const [maxZoom, setMaxZoom] = useState(15);

  const [isDownloading, setIsDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [lastCompleted, setLastCompleted] = useState<SavedRegion | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  const estimate = useMemo(() => {
    if (!insetBounds) {
      return { count: 0, truncated: false, estimatedBytes: 0 };
    }
    const safeMin = Math.min(minZoom, maxZoom);
    const safeMax = Math.max(minZoom, maxZoom);
    const { totalEstimated, truncated } = enumerateTilesForBounds(
      insetBounds,
      safeMin,
      safeMax
    );
    const avgKB = MAP_STYLES[styleId].avgTileKB;
    return {
      count: totalEstimated,
      truncated,
      estimatedBytes: totalEstimated * avgKB * 1024,
    };
  }, [insetBounds, minZoom, maxZoom, styleId]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() || !isOnline) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const results = await searchPlaceOnline(searchQuery);
      setSearchResults(results);
      if (results.length === 0) {
        setSearchError('No matching places found.');
      }
    } catch {
      setSearchError('Unable to reach search service.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleSelectPlace = (place: PlaceSearchResult) => {
    const shortName = place.displayName.split(',')[0].trim();
    setRegionName(shortName || 'Saved Area');
    setSearchResults([]);
    onJumpToPlace(place);
  };

  const handleMatchCurrentZoom = () => {
    const clamped = Math.max(8, Math.min(16, Math.round(currentZoom)));
    setMinZoom(Math.max(8, clamped - 1));
    setMaxZoom(Math.min(17, clamped + 2));
  };

  const handleStartDownload = async () => {
    if (!insetBounds || !isOnline || estimate.truncated || estimate.count === 0) {
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsDownloading(true);
    setDownloadError(null);
    setLastCompleted(null);
    setProgress({ completed: 0, total: estimate.count, bytesDownloaded: 0, failed: 0 });

    try {
      const saved = await downloadMapRegion({
        name: regionName,
        styleId,
        bounds: insetBounds,
        minZoom: Math.min(minZoom, maxZoom),
        maxZoom: Math.max(minZoom, maxZoom),
        signal: controller.signal,
        onProgress: (p) => setProgress(p),
      });
      setLastCompleted(saved);
      onDownloadComplete(saved);
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        setDownloadError('Download cancelled.');
      } else {
        setDownloadError((err as Error).message || 'Download failed.');
      }
    } finally {
      setIsDownloading(false);
      abortRef.current = null;
    }
  };

  const handleCancelDownload = () => {
    abortRef.current?.abort();
  };

  const pct =
    progress && progress.total > 0
      ? Math.min(100, Math.round((progress.completed / progress.total) * 100))
      : 0;

  return (
    <div className="space-y-5">
      {/* Place search (only when online) */}
      <div>
        <label
          htmlFor="place-search-input"
          className="block text-xs font-semibold text-slate-700 mb-1.5"
        >
          Find a Place to Download
        </label>
        <form onSubmit={handleSearch} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="place-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              disabled={!isOnline || isDownloading}
              placeholder={
                isOnline ? 'City, park, or address...' : 'Reconnect to search places'
              }
              className="w-full min-h-[44px] pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-teal-600 focus:outline-none disabled:opacity-60"
            />
          </div>
          <button
            type="submit"
            disabled={!isOnline || isSearching || !searchQuery.trim() || isDownloading}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 transition whitespace-nowrap shrink-0"
          >
            {isSearching ? 'Searching...' : 'Go'}
          </button>
        </form>

        {searchError && (
          <p className="mt-1.5 text-xs text-rose-600">{searchError}</p>
        )}

        {searchResults.length > 0 && (
          <ul className="mt-2 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden shadow-sm">
            {searchResults.map((res, idx) => (
              <li key={`${res.lat}-${res.lng}-${idx}`}>
                <button
                  type="button"
                  onClick={() => handleSelectPlace(res)}
                  className="w-full text-left px-3 py-2.5 text-xs text-slate-700 hover:bg-teal-50 hover:text-teal-900 transition"
                >
                  {res.displayName}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Selected box summary */}
      <div className="pt-4 border-t border-slate-100 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Blue Box Selection
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Pan or zoom the map to frame the area you need offline.
            </p>
          </div>
          <button
            type="button"
            onClick={handleMatchCurrentZoom}
            disabled={isDownloading}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition whitespace-nowrap shrink-0"
          >
            Fit Zoom ({Math.round(currentZoom)})
          </button>
        </div>

        <div>
          <label
            htmlFor="region-name-input"
            className="block text-xs font-semibold text-slate-700 mb-1.5"
          >
            Region Name
          </label>
          <input
            id="region-name-input"
            type="text"
            value={regionName}
            onChange={(e) => setRegionName(e.target.value)}
            disabled={isDownloading}
            maxLength={48}
            placeholder="e.g., Yosemite Valley"
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
          />
        </div>

        {/* Zoom range controls */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="min-zoom-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Min Detail (Zoom)
            </label>
            <select
              id="min-zoom-select"
              value={minZoom}
              disabled={isDownloading}
              onChange={(e) => {
                const v = Number(e.target.value);
                setMinZoom(v);
                if (v > maxZoom) setMaxZoom(v);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
            >
              {[8, 9, 10, 11, 12, 13, 14, 15].map((z) => (
                <option key={z} value={z}>
                  Zoom {z}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label
              htmlFor="max-zoom-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Max Detail (Zoom)
            </label>
            <select
              id="max-zoom-select"
              value={maxZoom}
              disabled={isDownloading}
              onChange={(e) => {
                const v = Number(e.target.value);
                setMaxZoom(v);
                if (v < minZoom) setMinZoom(v);
              }}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
            >
              {[10, 11, 12, 13, 14, 15, 16, 17].map((z) => (
                <option key={z} value={z} disabled={z < minZoom}>
                  Zoom {z}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Unboxed estimate metadata */}
        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Map Style</span>
            <span className="font-medium text-slate-800">
              {MAP_STYLES[styleId].label}
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Tiles in Selection</span>
            <span
              className={`font-mono font-semibold ${
                estimate.truncated ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {estimate.count.toLocaleString()} tiles
            </span>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Estimated Storage</span>
            <span className="font-mono font-medium text-slate-800">
              ~{formatBytes(estimate.estimatedBytes)}
            </span>
          </div>
        </div>

        {estimate.truncated && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
            Selection is {estimate.count.toLocaleString()} tiles (max 2,500 per
            download). Zoom in closer on the map or lower Max Detail.
          </p>
        )}

        {!isOnline && (
          <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5">
            You are currently offline. Connect to Wi-Fi or cellular data to
            download new regions.
          </p>
        )}

        {downloadError && (
          <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">
            {downloadError}
          </p>
        )}

        {lastCompleted && !isDownloading && (
          <div className="text-xs text-teal-900 bg-teal-50 border border-teal-200 rounded-xl px-3 py-2.5">
            Saved <span className="font-semibold">{lastCompleted.name}</span> ·{' '}
            <span className="font-mono">{lastCompleted.tileCount} tiles</span> ·{' '}
            <span className="font-mono">{formatBytes(lastCompleted.totalBytes)}</span>.
            Ready for offline use.
          </div>
        )}

        {isDownloading && progress ? (
          <div className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-teal-900 flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Downloading Tiles
              </span>
              <span className="font-mono font-semibold text-teal-900">
                {pct}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-teal-100 overflow-hidden">
              <div
                className="h-full bg-teal-700 transition-transform duration-150 origin-left"
                style={{ transform: `scaleX(${pct / 100})` }}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-slate-600 font-mono">
              <span>
                {progress.completed} / {progress.total} tiles
              </span>
              <span>{formatBytes(progress.bytesDownloaded)}</span>
            </div>
            <button
              type="button"
              onClick={handleCancelDownload}
              className="w-full min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              <X className="w-4 h-4" />
              Cancel Download
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleStartDownload}
            disabled={!isOnline || estimate.truncated || estimate.count === 0}
            className="w-full min-h-[48px] flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-teal-800 active:scale-[0.99] disabled:opacity-45 disabled:cursor-not-allowed transition"
          >
            <Download className="w-4 h-4" />
            Download Map Area
          </button>
        )}
      </div>
    </div>
  );
};
