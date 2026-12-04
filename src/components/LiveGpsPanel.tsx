import React, { useState } from 'react';
import {
  Crosshair,
  Flag,
  Play,
  RefreshCw,
  Square,
  Trash2,
} from 'lucide-react';
import { GpsStatus, LiveLocationFix } from '../hooks/useLiveLocation';
import { SavedWaypoint } from '../lib/tileStore';

interface LiveGpsPanelProps {
  fix: LiveLocationFix | null;
  status: GpsStatus;
  errorMessage: string | null;
  isSimulating: boolean;
  isRecordingTrack: boolean;
  trackPointsCount: number;
  totalTrackDistance: number;
  mapCenter: { lat: number; lng: number };
  waypoints: SavedWaypoint[];
  pendingPinCoords: { lat: number; lng: number } | null;
  onClearPendingPin: () => void;
  onRetryGps: () => void;
  onStartSimulator: () => void;
  onStopSimulator: () => void;
  onCenterOnGps: () => void;
  onToggleTrackRecording: () => void;
  onClearTrack: () => void;
  onSaveWaypoint: (wp: { name: string; note: string; lat: number; lng: number }) => void;
  onFlyToWaypoint: (wp: SavedWaypoint) => void;
  onDeleteWaypoint: (id: string) => void;
}

export const LiveGpsPanel: React.FC<LiveGpsPanelProps> = ({
  fix,
  status,
  errorMessage,
  isSimulating,
  isRecordingTrack,
  trackPointsCount,
  totalTrackDistance,
  mapCenter,
  waypoints,
  pendingPinCoords,
  onClearPendingPin,
  onRetryGps,
  onStartSimulator,
  onStopSimulator,
  onCenterOnGps,
  onToggleTrackRecording,
  onClearTrack,
  onSaveWaypoint,
  onFlyToWaypoint,
  onDeleteWaypoint,
}) => {
  const [wpName, setWpName] = useState('');
  const [wpNote, setWpNote] = useState('');

  const targetCoords = pendingPinCoords ?? (fix ? { lat: fix.lat, lng: fix.lng } : mapCenter);

  const handleAddWaypoint = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = wpName.trim() || `Pin ${waypoints.length + 1}`;
    onSaveWaypoint({
      name: cleanName,
      note: wpNote.trim(),
      lat: targetCoords.lat,
      lng: targetCoords.lng,
    });
    setWpName('');
    setWpNote('');
    onClearPendingPin();
  };

  const formatDistance = (meters: number) => {
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(2)} km`;
  };

  const statusLabel =
    isSimulating
      ? 'GPS Test Simulator Active'
      : status === 'active'
      ? 'Satellite / Device GPS Active'
      : status === 'acquiring'
      ? 'Acquiring GPS Signal...'
      : status === 'denied'
      ? 'Location Permission Denied'
      : 'GPS Signal Unavailable';

  return (
    <div className="space-y-5">
      {/* GPS Fix Telemetry */}
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-semibold text-slate-800">
            {statusLabel}
          </div>
          {fix && (
            <button
              type="button"
              onClick={onCenterOnGps}
              className="min-h-[36px] px-2.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 transition flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Center
            </button>
          )}
        </div>

        {fix ? (
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
              <div className="text-[11px] text-slate-500">Latitude</div>
              <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                {fix.lat.toFixed(5)}°
              </div>
            </div>
            <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
              <div className="text-[11px] text-slate-500">Longitude</div>
              <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                {fix.lng.toFixed(5)}°
              </div>
            </div>
            <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
              <div className="text-[11px] text-slate-500">Accuracy</div>
              <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                ±{Math.round(fix.accuracy)} m
              </div>
            </div>
            <div className="rounded-lg bg-white border border-slate-200/80 p-2.5">
              <div className="text-[11px] text-slate-500">Speed</div>
              <div className="text-sm font-mono font-semibold text-slate-900 mt-0.5">
                {fix.speed !== null && !Number.isNaN(fix.speed)
                  ? `${(fix.speed * 3.6).toFixed(1)} km/h`
                  : '0.0 km/h'}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs text-slate-600">
            {errorMessage || 'Waiting for device GPS coordinates...'}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {!isSimulating ? (
            <>
              <button
                type="button"
                onClick={onRetryGps}
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh GPS
              </button>
              <button
                type="button"
                onClick={onStartSimulator}
                className="min-h-[40px] px-3 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition flex items-center gap-1.5"
              >
                <Play className="w-3.5 h-3.5" />
                Test Movement
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onStopSimulator}
              className="min-h-[40px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition flex items-center gap-1.5"
            >
              <Square className="w-3.5 h-3.5" />
              Use Real Device GPS
            </button>
          )}
        </div>
      </div>

      {/* Offline Breadcrumb Track */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Breadcrumb Trail
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              {formatDistance(totalTrackDistance)} · {trackPointsCount} points
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleTrackRecording}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
                isRecordingTrack
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'bg-slate-900 text-white hover:bg-slate-800'
              }`}
            >
              {isRecordingTrack ? (
                <>
                  <Square className="w-3.5 h-3.5" />
                  Stop
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Record
                </>
              )}
            </button>
            {trackPointsCount > 0 && !isRecordingTrack && (
              <button
                type="button"
                onClick={onClearTrack}
                aria-label="Clear recorded trail"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Offline Waypoints */}
      <div className="pt-4 border-t border-slate-100 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Offline Waypoints
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {pendingPinCoords
              ? `Using tapped map location (${pendingPinCoords.lat.toFixed(4)}, ${pendingPinCoords.lng.toFixed(4)})`
              : fix
              ? 'Save your current GPS spot or tap the map to mark a point.'
              : 'Tap anywhere on the map or save the current map center.'}
          </p>
        </div>

        <form onSubmit={handleAddWaypoint} className="space-y-2.5">
          <input
            type="text"
            value={wpName}
            onChange={(e) => setWpName(e.target.value)}
            placeholder="Waypoint name (e.g., Trailhead Camp)"
            maxLength={40}
            className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
          />
          <div className="flex gap-2">
            <input
              type="text"
              value={wpNote}
              onChange={(e) => setWpNote(e.target.value)}
              placeholder="Optional note..."
              maxLength={80}
              className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 focus:bg-white focus:border-teal-600 focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Flag className="w-3.5 h-3.5" />
              Save Pin
            </button>
          </div>
        </form>

        {waypoints.length > 0 && (
          <ul className="divide-y divide-slate-100 border border-slate-200 rounded-xl bg-white overflow-hidden">
            {waypoints.map((wp) => (
              <li
                key={wp.id}
                className="flex items-center justify-between gap-2 px-3 py-2.5"
              >
                <button
                  type="button"
                  onClick={() => onFlyToWaypoint(wp)}
                  className="flex-1 min-w-0 text-left py-1"
                >
                  <div className="text-sm font-medium text-slate-900 truncate">
                    {wp.name}
                  </div>
                  <div className="text-xs text-slate-500 font-mono truncate">
                    {wp.lat.toFixed(4)}, {wp.lng.toFixed(4)}
                    {wp.note ? ` · ${wp.note}` : ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteWaypoint(wp.id)}
                  aria-label={`Delete ${wp.name}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};
