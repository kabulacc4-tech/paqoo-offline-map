import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  Layers,
  Minus,
  Plus,
} from 'lucide-react';
import {
  GeoBounds,
  MAP_STYLES,
  MapStyleId,
  SavedRegion,
  SavedWaypoint,
  getTileBlob,
} from '../lib/tileStore';
import { LiveLocationFix } from '../hooks/useLiveLocation';

interface OfflineMapCanvasProps {
  styleId: MapStyleId;
  onChangeStyle: (style: MapStyleId) => void;
  offlineModeActive: boolean;
  savedRegions: SavedRegion[];
  waypoints: SavedWaypoint[];
  liveFix: LiveLocationFix | null;
  followGps: boolean;
  onToggleFollowGps: (follow: boolean) => void;
  trackPoints: Array<{ lat: number; lng: number; timestamp: number }>;
  showDownloadPreview: boolean;
  onBoundsChange: (viewportBounds: GeoBounds, insetBounds: GeoBounds, zoom: number, center: { lat: number; lng: number }) => void;
  flyToTarget: { bounds?: GeoBounds; lat?: number; lng?: number; zoom?: number; nonce: number } | null;
  onMapLongPressOrClick?: (lat: number, lng: number) => void;
  tileRefreshNonce: number;
}

function createOfflinePlaceholderDataUrl(z: number, x: number, y: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#EEF2F6';
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 255, 255);
    ctx.beginPath();
    for (let i = 32; i < 256; i += 64) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
    }
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('NOT CACHED OFFLINE', 128, 124);
    ctx.font = '400 10px "JetBrains Mono", monospace';
    ctx.fillText(`${z}/${x}/${y}`, 128, 140);
  }
  return canvas.toDataURL('image/png');
}

export const OfflineMapCanvas: React.FC<OfflineMapCanvasProps> = ({
  styleId,
  onChangeStyle,
  offlineModeActive,
  savedRegions,
  waypoints,
  liveFix,
  followGps,
  onToggleFollowGps,
  trackPoints,
  showDownloadPreview,
  onBoundsChange,
  flyToTarget,
  onMapLongPressOrClick,
  tileRefreshNonce,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const regionsLayerRef = useRef<L.LayerGroup | null>(null);
  const previewBoxRef = useRef<L.Rectangle | null>(null);
  const gpsMarkerRef = useRef<L.Marker | null>(null);
  const gpsAccuracyRef = useRef<L.Circle | null>(null);
  const trackLineRef = useRef<L.Polyline | null>(null);
  const waypointsLayerRef = useRef<L.LayerGroup | null>(null);

  const [styleMenuOpen, setStyleMenuOpen] = useState(false);

  const offlineRef = useRef(offlineModeActive);
  offlineRef.current = offlineModeActive;

  const styleRef = useRef(styleId);
  styleRef.current = styleId;

  const onBoundsChangeRef = useRef(onBoundsChange);
  onBoundsChangeRef.current = onBoundsChange;

  const onMapClickRef = useRef(onMapLongPressOrClick);
  onMapClickRef.current = onMapLongPressOrClick;

  const followGpsRef = useRef(followGps);
  followGpsRef.current = followGps;

  const emitBounds = (map: L.Map) => {
    const b = map.getBounds();
    const north = b.getNorth();
    const south = b.getSouth();
    const east = b.getEast();
    const west = b.getWest();

    const latSpan = north - south;
    const lngSpan = east - west;
    const padLat = latSpan * 0.14;
    const padLng = lngSpan * 0.14;

    const c = map.getCenter();
    onBoundsChangeRef.current(
      { north, south, east, west },
      {
        north: north - padLat,
        south: south + padLat,
        east: east - padLng,
        west: west + padLng,
      },
      map.getZoom(),
      { lat: c.lat, lng: c.lng }
    );
  };

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [37.7749, -122.4194],
      zoom: 13,
      zoomControl: false,
      minZoom: 3,
      maxZoom: 18,
    });

    mapRef.current = map;
    regionsLayerRef.current = L.layerGroup().addTo(map);
    waypointsLayerRef.current = L.layerGroup().addTo(map);

    map.on('moveend zoomend', () => {
      emitBounds(map);
    });

    map.on('dragstart', () => {
      if (followGpsRef.current) {
        onToggleFollowGps(false);
      }
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      if (onMapClickRef.current) {
        onMapClickRef.current(e.latlng.lat, e.latlng.lng);
      }
    });

    emitBounds(map);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Build / refresh IndexedDB-backed TileLayer when style, offline mode, or newly downloaded tiles change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const activeStyle = MAP_STYLES[styleId];
    const objectUrls = new Map<HTMLImageElement, string>();

    const OfflineTileLayer = L.TileLayer.extend({
      createTile(coords: L.Coords, done: L.DoneCallback) {
        const tile = document.createElement('img');
        tile.alt = '';
        tile.setAttribute('role', 'presentation');
        tile.crossOrigin = 'anonymous';

        let cancelled = false;
        (tile as unknown as { _cancelTileLoad?: () => void })._cancelTileLoad = () => {
          cancelled = true;
        };

        getTileBlob(styleRef.current, coords.z, coords.x, coords.y)
          .then((blob) => {
            if (cancelled) return;
            if (blob) {
              const objUrl = URL.createObjectURL(blob);
              objectUrls.set(tile, objUrl);
              tile.onload = () => {
                URL.revokeObjectURL(objUrl);
                objectUrls.delete(tile);
                done(undefined, tile);
              };
              tile.onerror = () => {
                URL.revokeObjectURL(objUrl);
                objectUrls.delete(tile);
                done(undefined, tile);
              };
              tile.src = objUrl;
              return;
            }

            if (offlineRef.current || !navigator.onLine) {
              tile.onload = () => done(undefined, tile);
              tile.src = createOfflinePlaceholderDataUrl(coords.z, coords.x, coords.y);
              return;
            }

            tile.onload = () => done(undefined, tile);
            tile.onerror = () => {
              tile.onload = () => done(undefined, tile);
              tile.src = createOfflinePlaceholderDataUrl(coords.z, coords.x, coords.y);
            };
            tile.src = activeStyle.urlTemplate(coords.z, coords.x, coords.y);
          })
          .catch(() => {
            if (cancelled) return;
            tile.onload = () => done(undefined, tile);
            tile.src = createOfflinePlaceholderDataUrl(coords.z, coords.x, coords.y);
          });

        return tile;
      },
    });

    const layer = new (OfflineTileLayer as unknown as new (
      url: string,
      opts: L.TileLayerOptions
    ) => L.TileLayer)('', {
      attribution: activeStyle.attribution,
      maxZoom: 18,
      minZoom: 3,
      tileSize: 256,
    });

    layer.on('tileunload', (ev: L.TileEvent) => {
      const img = ev.tile as HTMLImageElement;
      const cancel = (img as unknown as { _cancelTileLoad?: () => void })._cancelTileLoad;
      if (cancel) cancel();
      const url = objectUrls.get(img);
      if (url) {
        URL.revokeObjectURL(url);
        objectUrls.delete(img);
      }
    });

    layer.addTo(map);
    tileLayerRef.current = layer;

    return () => {
      objectUrls.forEach((u) => URL.revokeObjectURL(u));
      objectUrls.clear();
    };
  }, [styleId, offlineModeActive, tileRefreshNonce]);

  // Render saved region bounding boxes
  useEffect(() => {
    const group = regionsLayerRef.current;
    if (!group) return;
    group.clearLayers();

    savedRegions.forEach((reg) => {
      const rect = L.rectangle(
        [
          [reg.bounds.south, reg.bounds.west],
          [reg.bounds.north, reg.bounds.east],
        ],
        {
          color: '#0F766E',
          weight: 2,
          dashArray: '6 4',
          fillColor: '#14B8A6',
          fillOpacity: 0.08,
          interactive: false,
        }
      );
      rect.addTo(group);
    });
  }, [savedRegions]);

  // Render download selection box when Download tab is active
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const updatePreview = () => {
      if (!showDownloadPreview) {
        if (previewBoxRef.current) {
          map.removeLayer(previewBoxRef.current);
          previewBoxRef.current = null;
        }
        return;
      }

      const b = map.getBounds();
      const latSpan = b.getNorth() - b.getSouth();
      const lngSpan = b.getEast() - b.getWest();
      const padLat = latSpan * 0.14;
      const padLng = lngSpan * 0.14;

      const insetBounds: L.LatLngBoundsExpression = [
        [b.getSouth() + padLat, b.getWest() + padLng],
        [b.getNorth() - padLat, b.getEast() - padLng],
      ];

      if (previewBoxRef.current) {
        previewBoxRef.current.setBounds(insetBounds);
      } else {
        previewBoxRef.current = L.rectangle(insetBounds, {
          color: '#2563EB',
          weight: 2,
          dashArray: '8 5',
          fillColor: '#3B82F6',
          fillOpacity: 0.08,
          interactive: false,
        }).addTo(map);
      }
    };

    updatePreview();
    map.on('move zoom', updatePreview);

    return () => {
      map.off('move zoom', updatePreview);
      if (previewBoxRef.current && !showDownloadPreview) {
        map.removeLayer(previewBoxRef.current);
        previewBoxRef.current = null;
      }
    };
  }, [showDownloadPreview]);

  // Render live GPS location marker & accuracy circle
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!liveFix) {
      if (gpsMarkerRef.current) {
        map.removeLayer(gpsMarkerRef.current);
        gpsMarkerRef.current = null;
      }
      if (gpsAccuracyRef.current) {
        map.removeLayer(gpsAccuracyRef.current);
        gpsAccuracyRef.current = null;
      }
      return;
    }

    const pos: L.LatLngExpression = [liveFix.lat, liveFix.lng];

    if (gpsAccuracyRef.current) {
      gpsAccuracyRef.current.setLatLng(pos);
      gpsAccuracyRef.current.setRadius(Math.max(liveFix.accuracy, 5));
    } else {
      gpsAccuracyRef.current = L.circle(pos, {
        radius: Math.max(liveFix.accuracy, 5),
        color: '#2563EB',
        weight: 1,
        opacity: 0.35,
        fillColor: '#3B82F6',
        fillOpacity: 0.14,
        interactive: false,
      }).addTo(map);
    }

    const rotation =
      liveFix.heading !== null && !Number.isNaN(liveFix.heading)
        ? `transform: rotate(${liveFix.heading}deg);`
        : '';

    const gpsHtml = `
      <div class="relative flex items-center justify-center w-8 h-8">
        <span class="gps-pulse-ring absolute w-7 h-7 rounded-full bg-blue-500/35"></span>
        ${
          liveFix.heading !== null && !Number.isNaN(liveFix.heading)
            ? `<span style="${rotation}" class="absolute inset-0 flex items-start justify-center"><span class="w-0 h-0 border-l-[5px] border-r-[5px] border-b-[8px] border-l-transparent border-r-transparent border-b-blue-600 -mt-1"></span></span>`
            : ''
        }
        <span class="relative w-4 h-4 rounded-full bg-blue-600 border-[2.5px] border-white shadow-md"></span>
      </div>
    `;

    const icon = L.divIcon({
      className: '',
      html: gpsHtml,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });

    if (gpsMarkerRef.current) {
      gpsMarkerRef.current.setLatLng(pos);
      gpsMarkerRef.current.setIcon(icon);
    } else {
      gpsMarkerRef.current = L.marker(pos, { icon, zIndexOffset: 1000 }).addTo(map);
    }

    if (followGps) {
      map.panTo(pos, { animate: true, duration: 0.45 });
    }
  }, [liveFix, followGps]);

  // Render GPS breadcrumb track
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    const coords: L.LatLngExpression[] = trackPoints.map((p) => [p.lat, p.lng]);
    if (coords.length < 2) {
      if (trackLineRef.current) {
        map.removeLayer(trackLineRef.current);
        trackLineRef.current = null;
      }
      return;
    }

    if (trackLineRef.current) {
      trackLineRef.current.setLatLngs(coords);
    } else {
      trackLineRef.current = L.polyline(coords, {
        color: '#D97706',
        weight: 4,
        opacity: 0.9,
        lineJoin: 'round',
      }).addTo(map);
    }
  }, [trackPoints]);

  // Render saved waypoints
  useEffect(() => {
    const group = waypointsLayerRef.current;
    if (!group) return;
    group.clearLayers();

    waypoints.forEach((wp) => {
      const icon = L.divIcon({
        className: '',
        html: `<div class="flex flex-col items-center">
          <div class="w-6 h-6 rounded-full bg-teal-700 border-2 border-white shadow-md flex items-center justify-center text-white text-[10px] font-bold">W</div>
          <div class="w-1.5 h-1.5 bg-teal-700 rotate-45 -mt-1 border-r border-b border-white"></div>
        </div>`,
        iconSize: [24, 28],
        iconAnchor: [12, 26],
      });

      const marker = L.marker([wp.lat, wp.lng], { icon });
      marker.bindPopup(
        `<div style="font-family: 'Plus Jakarta Sans', sans-serif; min-width: 140px;">
          <div style="font-weight: 600; font-size: 13px; color: #0F172A;">${escapeHtml(wp.name)}</div>
          ${wp.note ? `<div style="font-size: 12px; color: #475569; margin-top: 2px;">${escapeHtml(wp.note)}</div>` : ''}
          <div style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #64748B; margin-top: 4px;">${wp.lat.toFixed(5)}, ${wp.lng.toFixed(5)}</div>
        </div>`
      );
      marker.addTo(group);
    });
  }, [waypoints]);

  // Handle flyTo requests from region list, search, or center GPS
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !flyToTarget) return;

    if (flyToTarget.bounds) {
      map.fitBounds(
        [
          [flyToTarget.bounds.south, flyToTarget.bounds.west],
          [flyToTarget.bounds.north, flyToTarget.bounds.east],
        ],
        { padding: [28, 28], maxZoom: 16 }
      );
    } else if (flyToTarget.lat !== undefined && flyToTarget.lng !== undefined) {
      map.setView(
        [flyToTarget.lat, flyToTarget.lng],
        flyToTarget.zoom ?? Math.max(map.getZoom(), 14),
        { animate: true }
      );
    }
  }, [flyToTarget]);

  const handleCenterOnGps = () => {
    const map = mapRef.current;
    if (!map || !liveFix) return;
    onToggleFollowGps(true);
    map.setView([liveFix.lat, liveFix.lng], Math.max(map.getZoom(), 15), {
      animate: true,
    });
  };

  return (
    <div className="relative w-full h-full">
      <div ref={containerRef} className="w-full h-full" />

      {/* Right-side floating map controls (>= 44x44px touch targets) */}
      <div className="absolute right-3 top-16 lg:top-4 z-[400] flex flex-col gap-2">
        <div className="relative">
          <button
            type="button"
            onClick={() => setStyleMenuOpen((prev) => !prev)}
            aria-label="Switch map style"
            title="Switch map style"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/95 backdrop-blur-md text-slate-800 shadow-md border border-slate-200/90 hover:bg-slate-50 active:scale-[0.97] transition"
          >
            <Layers className="w-5 h-5" />
          </button>

          {styleMenuOpen && (
            <div className="absolute right-12 top-0 w-52 rounded-xl bg-white shadow-lg border border-slate-200 p-1.5 z-[450]">
              {(Object.keys(MAP_STYLES) as MapStyleId[]).map((id) => {
                const active = id === styleId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onChangeStyle(id);
                      setStyleMenuOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-medium transition flex items-center justify-between ${
                      active
                        ? 'bg-teal-50 text-teal-800'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="truncate">{MAP_STYLES[id].label}</span>
                    {active && (
                      <span className="text-[11px] font-semibold text-teal-700 shrink-0 ml-2">
                        Active
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col rounded-xl bg-white/95 backdrop-blur-md shadow-md border border-slate-200/90 overflow-hidden">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Zoom in"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-800 hover:bg-slate-50 active:bg-slate-100 border-b border-slate-200/70 transition"
          >
            <Plus className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Zoom out"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-800 hover:bg-slate-50 active:bg-slate-100 transition"
          >
            <Minus className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleCenterOnGps}
          disabled={!liveFix}
          aria-label="Center on live location"
          title={liveFix ? 'Center on live location' : 'Waiting for GPS fix'}
          className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl shadow-md border transition active:scale-[0.97] ${
            followGps && liveFix
              ? 'bg-blue-600 text-white border-blue-600'
              : liveFix
              ? 'bg-white/95 backdrop-blur-md text-slate-800 border-slate-200/90 hover:bg-slate-50'
              : 'bg-white/75 text-slate-400 border-slate-200/70 cursor-not-allowed'
          }`}
        >
          <Crosshair className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
