import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Download,
  FolderCheck,
  Navigation,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { OfflineMapCanvas } from './components/OfflineMapCanvas';
import { DownloadPanel } from './components/DownloadPanel';
import { SavedRegionsPanel } from './components/SavedRegionsPanel';
import { LiveGpsPanel } from './components/LiveGpsPanel';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SplashScreen } from './components/SplashScreen';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useLiveLocation } from './hooks/useLiveLocation';
import {
  GeoBounds,
  MapStyleId,
  PlaceSearchResult,
  SavedRegion,
  SavedWaypoint,
  deleteSavedRegion,
  deleteWaypoint,
  formatBytes,
  getOfflineStats,
  listSavedRegions,
  listWaypoints,
  saveWaypoint,
} from './lib/tileStore';

type ActiveTab = 'download' | 'saved' | 'gps';

export default function App() {
  const isBrowserOnline = useOnlineStatus();
  const [simulatedOffline, setSimulatedOffline] = useState(false);
  const offlineModeActive = !isBrowserOnline || simulatedOffline;

  const [showSplash, setShowSplash] = useState(true);
  const [splashMounted, setSplashMounted] = useState(true);

  const [activeTab, setActiveTab] = useState<ActiveTab>('download');
  const [mobileSheetOpen, setMobileSheetOpen] = useState(true);
  const [styleId, setStyleId] = useState<MapStyleId>('voyager');

  const [savedRegions, setSavedRegions] = useState<SavedRegion[]>([]);
  const [waypoints, setWaypoints] = useState<SavedWaypoint[]>([]);
  const [offlineStats, setOfflineStats] = useState<{
    totalTiles: number;
    totalBytes: number;
  }>({ totalTiles: 0, totalBytes: 0 });

  const [insetBounds, setInsetBounds] = useState<GeoBounds | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(13);
  const [mapCenter, setMapCenter] = useState<{ lat: number; lng: number }>({
    lat: 37.7749,
    lng: -122.4194,
  });

  const [flyToTarget, setFlyToTarget] = useState<{
    bounds?: GeoBounds;
    lat?: number;
    lng?: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const [followGps, setFollowGps] = useState(false);
  const [pendingPinCoords, setPendingPinCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [tileRefreshNonce, setTileRefreshNonce] = useState(0);

  const hasInitialCenteredRef = useRef(false);

  const {
    fix,
    status: gpsStatus,
    errorMessage: gpsError,
    isSimulating,
    isRecordingTrack,
    trackPoints,
    totalTrackDistance,
    startRealGps,
    startSimulatedGps,
    stopSimulation,
    toggleTrackRecording,
    clearTrack,
  } = useLiveLocation();

  const refreshPersistence = useCallback(async () => {
    try {
      const [regions, wps, stats] = await Promise.all([
        listSavedRegions(),
        listWaypoints(),
        getOfflineStats(),
      ]);
      setSavedRegions(regions);
      setWaypoints(wps);
      setOfflineStats({
        totalTiles: stats.totalTiles,
        totalBytes: stats.totalBytes,
      });
    } catch {
      // IndexedDB unavailable in restricted environments
    }
  }, []);

  useEffect(() => {
    let minDelayDone = false;
    let dbReady = false;

    const tryDismiss = () => {
      if (minDelayDone && dbReady) {
        setShowSplash(false);
      }
    };

    const minTimer = window.setTimeout(() => {
      minDelayDone = true;
      tryDismiss();
    }, 1100);

    const removeTimer = window.setTimeout(() => {
      setSplashMounted(false);
    }, 1500);

    refreshPersistence().finally(() => {
      dbReady = true;
      tryDismiss();
    });

    return () => {
      window.clearTimeout(minTimer);
      window.clearTimeout(removeTimer);
    };
  }, [refreshPersistence]);

  // Center map once when first real GPS fix arrives
  useEffect(() => {
    if (fix && !hasInitialCenteredRef.current) {
      hasInitialCenteredRef.current = true;
      setFlyToTarget({
        lat: fix.lat,
        lng: fix.lng,
        zoom: 14,
        nonce: Date.now(),
      });
    }
  }, [fix]);

  const handleBoundsChange = useCallback(
    (
      _viewport: GeoBounds,
      inset: GeoBounds,
      zoom: number,
      center: { lat: number; lng: number }
    ) => {
      setInsetBounds(inset);
      setCurrentZoom(zoom);
      setMapCenter(center);
    },
    []
  );

  const handleJumpToPlace = (place: PlaceSearchResult) => {
    setFlyToTarget({
      bounds: place.bounds,
      nonce: Date.now(),
    });
  };

  const handleDownloadComplete = async (_region: SavedRegion) => {
    await refreshPersistence();
    setTileRefreshNonce((n) => n + 1);
  };

  const handleFlyToRegion = (region: SavedRegion) => {
    setStyleId(region.styleId);
    setFollowGps(false);
    setFlyToTarget({
      bounds: region.bounds,
      nonce: Date.now(),
    });
    setMobileSheetOpen(false);
  };

  const handleDeleteRegion = async (regionId: string) => {
    await deleteSavedRegion(regionId);
    await refreshPersistence();
    setTileRefreshNonce((n) => n + 1);
  };

  const handleSaveWaypoint = async (wp: {
    name: string;
    note: string;
    lat: number;
    lng: number;
  }) => {
    await saveWaypoint({
      id: `wp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: wp.name,
      note: wp.note,
      lat: wp.lat,
      lng: wp.lng,
      createdAt: Date.now(),
    });
    await refreshPersistence();
  };

  const handleDeleteWaypoint = async (id: string) => {
    await deleteWaypoint(id);
    await refreshPersistence();
  };

  const handleFlyToWaypoint = (wp: SavedWaypoint) => {
    setFollowGps(false);
    setFlyToTarget({
      lat: wp.lat,
      lng: wp.lng,
      zoom: 15,
      nonce: Date.now(),
    });
    setMobileSheetOpen(false);
  };

  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      if (activeTab === 'gps') {
        setPendingPinCoords({ lat, lng });
      }
    },
    [activeTab]
  );

  const handleMobileTabPress = (tab: ActiveTab) => {
    if (activeTab === tab && mobileSheetOpen) {
      setMobileSheetOpen(false);
    } else {
      setActiveTab(tab);
      setMobileSheetOpen(true);
    }
  };

  const tabContent = (
    <>
      {activeTab === 'download' && (
        <DownloadPanel
          styleId={styleId}
          insetBounds={insetBounds}
          currentZoom={currentZoom}
          isOnline={!offlineModeActive}
          onJumpToPlace={handleJumpToPlace}
          onDownloadComplete={handleDownloadComplete}
        />
      )}

      {activeTab === 'saved' && (
        <SavedRegionsPanel
          regions={savedRegions}
          simulatedOffline={simulatedOffline}
          isBrowserOnline={isBrowserOnline}
          onToggleSimulatedOffline={() => setSimulatedOffline((prev) => !prev)}
          onFlyToRegion={handleFlyToRegion}
          onDeleteRegion={handleDeleteRegion}
          onGoToDownload={() => setActiveTab('download')}
        />
      )}

      {activeTab === 'gps' && (
        <LiveGpsPanel
          fix={fix}
          status={gpsStatus}
          errorMessage={gpsError}
          isSimulating={isSimulating}
          isRecordingTrack={isRecordingTrack}
          trackPointsCount={trackPoints.length}
          totalTrackDistance={totalTrackDistance}
          mapCenter={mapCenter}
          waypoints={waypoints}
          pendingPinCoords={pendingPinCoords}
          onClearPendingPin={() => setPendingPinCoords(null)}
          onRetryGps={startRealGps}
          onStartSimulator={() => startSimulatedGps(mapCenter.lat, mapCenter.lng)}
          onStopSimulator={startRealGps}
          onCenterOnGps={() => {
            if (!fix) return;
            setFollowGps(true);
            setFlyToTarget({
              lat: fix.lat,
              lng: fix.lng,
              zoom: Math.max(currentZoom, 15),
              nonce: Date.now(),
            });
            setMobileSheetOpen(false);
          }}
          onToggleTrackRecording={toggleTrackRecording}
          onClearTrack={clearTrack}
          onSaveWaypoint={handleSaveWaypoint}
          onFlyToWaypoint={handleFlyToWaypoint}
          onDeleteWaypoint={handleDeleteWaypoint}
        />
      )}
    </>
  );

  return (
    <div className="h-[100dvh] w-full flex flex-col lg:flex-row overflow-hidden bg-slate-50">
      {splashMounted && <SplashScreen visible={showSplash} />}

      {/* Desktop Left Control Rail */}
      <aside className="hidden lg:flex lg:w-[400px] xl:w-[420px] shrink-0 h-full flex-col border-r border-slate-200 bg-white z-20">
        {/* Desktop Header */}
        <header className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Paqoo Offline Map
          </span>

          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${
                offlineModeActive ? 'text-amber-700' : 'text-teal-700'
              }`}
            >
              {offlineModeActive ? (
                <WifiOff className="w-3.5 h-3.5" />
              ) : (
                <Wifi className="w-3.5 h-3.5" />
              )}
              {offlineModeActive ? 'Offline Mode' : 'Online'}
            </span>
            <PWAInstallButton />
          </div>
        </header>

        {/* Desktop Segmented Navigation */}
        <div className="px-5 pt-4 pb-3 border-b border-slate-100">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
            <button
              type="button"
              onClick={() => setActiveTab('download')}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition whitespace-nowrap flex items-center justify-center gap-1.5 ${
                activeTab === 'download'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('saved')}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition whitespace-nowrap flex items-center justify-center gap-1.5 ${
                activeTab === 'saved'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderCheck className="w-3.5 h-3.5" />
              Saved ({savedRegions.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gps')}
              className={`min-h-[40px] px-2 rounded-lg text-xs font-semibold transition whitespace-nowrap flex items-center justify-center gap-1.5 ${
                activeTab === 'gps'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Navigation className="w-3.5 h-3.5" />
              Live GPS
            </button>
          </div>
        </div>

        {/* Scrollable Panel Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4">{tabContent}</div>

        {/* Quiet Storage Summary & Developer Attribution Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="font-mono">
              {offlineStats.totalTiles.toLocaleString()} tiles ·{' '}
              {formatBytes(offlineStats.totalBytes)}
            </span>
            <button
              type="button"
              onClick={() => setSimulatedOffline((prev) => !prev)}
              className="font-semibold text-slate-800 hover:text-teal-700 transition whitespace-nowrap"
            >
              {simulatedOffline ? 'Go Online' : 'Test Offline'}
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Developed by Haseebullah Ahmad
          </p>
        </div>
      </aside>

      {/* Main Map Stage */}
      <main className="relative flex-1 h-full w-full">
        {/* Mobile Top Compact Bar (52px) */}
        <header className="lg:hidden fixed top-0 left-0 right-0 z-[500] h-[52px] px-3 bg-white/92 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-3">
          <span className="font-display text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 truncate">
            Paqoo Offline Map
          </span>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSimulatedOffline((prev) => !prev)}
              className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition ${
                offlineModeActive
                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                  : 'bg-white border-slate-200 text-slate-700'
              }`}
            >
              {offlineModeActive ? (
                <WifiOff className="w-3.5 h-3.5" />
              ) : (
                <Wifi className="w-3.5 h-3.5 text-teal-700" />
              )}
              {offlineModeActive ? 'Offline' : 'Online'}
            </button>
            <PWAInstallButton />
          </div>
        </header>

        <OfflineMapCanvas
          styleId={styleId}
          onChangeStyle={setStyleId}
          offlineModeActive={offlineModeActive}
          savedRegions={savedRegions}
          waypoints={waypoints}
          liveFix={fix}
          followGps={followGps}
          onToggleFollowGps={setFollowGps}
          trackPoints={trackPoints}
          showDownloadPreview={activeTab === 'download'}
          onBoundsChange={handleBoundsChange}
          flyToTarget={flyToTarget}
          onMapLongPressOrClick={handleMapClick}
          tileRefreshNonce={tileRefreshNonce}
        />

        {/* Desktop live coordinate readout */}
        {fix && (
          <div className="hidden lg:flex items-center gap-3 absolute left-4 bottom-4 z-[400] rounded-xl bg-white/95 backdrop-blur-md border border-slate-200 shadow-md px-3.5 py-2 text-xs text-slate-700">
            <span className="font-mono font-semibold text-slate-900">
              {fix.lat.toFixed(5)}, {fix.lng.toFixed(5)}
            </span>
            <span aria-hidden="true" className="text-slate-300">
              |
            </span>
            <span className="font-mono text-slate-600">
              ±{Math.round(fix.accuracy)} m
            </span>
            {offlineModeActive && (
              <>
                <span aria-hidden="true" className="text-slate-300">
                  |
                </span>
                <span className="font-semibold text-amber-700">
                  Offline Tiles
                </span>
              </>
            )}
          </div>
        )}

        {/* Mobile Slide-Up Bottom Sheet */}
        {mobileSheetOpen && (
          <section
            aria-label="Map Controls"
            className="lg:hidden fixed bottom-[64px] left-0 right-0 z-[480] max-h-[62dvh] flex flex-col rounded-t-3xl bg-white shadow-2xl border-t border-slate-200"
          >
            <div className="flex items-center justify-between px-4 pt-2.5 pb-2 border-b border-slate-100 shrink-0">
              <div className="w-10" />
              <div className="w-10 h-1.5 rounded-full bg-slate-300" />
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Collapse panel"
                className="min-h-[36px] min-w-[40px] flex items-center justify-end text-slate-500 hover:text-slate-800"
              >
                <ChevronDown className="w-5 h-5" />
              </button>
            </div>
            <div className="overflow-y-auto px-4 py-4">{tabContent}</div>
          </section>
        )}

        {/* Mobile Fixed Bottom Thumb Navigation Bar (64px) */}
        <nav
          aria-label="Primary Navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-[500] h-[64px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-3"
        >
          <button
            type="button"
            onClick={() => handleMobileTabPress('download')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition ${
              activeTab === 'download' && mobileSheetOpen
                ? 'text-teal-700'
                : 'text-slate-600'
            }`}
          >
            <Download className="w-5 h-5" />
            <span className="text-[11px] font-semibold mt-1">Download</span>
          </button>

          <button
            type="button"
            onClick={() => handleMobileTabPress('saved')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition ${
              activeTab === 'saved' && mobileSheetOpen
                ? 'text-teal-700'
                : 'text-slate-600'
            }`}
          >
            <FolderCheck className="w-5 h-5" />
            <span className="text-[11px] font-semibold mt-1">
              Saved ({savedRegions.length})
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleMobileTabPress('gps')}
            className={`flex flex-col items-center justify-center min-h-[44px] transition ${
              activeTab === 'gps' && mobileSheetOpen
                ? 'text-teal-700'
                : 'text-slate-600'
            }`}
          >
            <Navigation className="w-5 h-5" />
            <span className="text-[11px] font-semibold mt-1">Live GPS</span>
          </button>
        </nav>
      </main>
    </div>
  );
}
