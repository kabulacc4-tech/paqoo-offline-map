export type MapStyleId = 'voyager' | 'osm' | 'positron';

export interface MapStyleOption {
  id: MapStyleId;
  label: string;
  attribution: string;
  avgTileKB: number;
  urlTemplate: (z: number, x: number, y: number) => string;
}

export const MAP_STYLES: Record<MapStyleId, MapStyleOption> = {
  voyager: {
    id: 'voyager',
    label: 'Voyager Street & Trail',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    avgTileKB: 18,
    urlTemplate: (z, x, y) =>
      `https://basemaps.cartocdn.com/rastertiles/voyager/${z}/${x}/${y}.png`,
  },
  osm: {
    id: 'osm',
    label: 'OpenStreetMap Standard',
    attribution: '&copy; OpenStreetMap contributors',
    avgTileKB: 24,
    urlTemplate: (z, x, y) =>
      `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
  },
  positron: {
    id: 'positron',
    label: 'High-Contrast Daylight',
    attribution: '&copy; OpenStreetMap &copy; CARTO',
    avgTileKB: 12,
    urlTemplate: (z, x, y) =>
      `https://basemaps.cartocdn.com/light_all/${z}/${x}/${y}.png`,
  },
};

export interface GeoBounds {
  north: number;
  south: number;
  east: number;
  west: number;
}

export interface SavedRegion {
  id: string;
  name: string;
  styleId: MapStyleId;
  bounds: GeoBounds;
  minZoom: number;
  maxZoom: number;
  tileCount: number;
  totalBytes: number;
  downloadedAt: number;
}

export interface SavedWaypoint {
  id: string;
  name: string;
  note: string;
  lat: number;
  lng: number;
  createdAt: number;
}

export interface TileCoord {
  z: number;
  x: number;
  y: number;
}

interface StoredTile {
  key: string;
  styleId: MapStyleId;
  z: number;
  x: number;
  y: number;
  blob: Blob;
  sizeBytes: number;
  regionIds: string[];
}

export interface DownloadProgress {
  completed: number;
  total: number;
  bytesDownloaded: number;
  failed: number;
}

const DB_NAME = 'trailcache-offline-v1';
const DB_VERSION = 1;
const STORE_TILES = 'tiles';
const STORE_REGIONS = 'regions';
const STORE_WAYPOINTS = 'waypoints';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_TILES)) {
        const tileStore = db.createObjectStore(STORE_TILES, { keyPath: 'key' });
        tileStore.createIndex('styleId', 'styleId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_REGIONS)) {
        db.createObjectStore(STORE_REGIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_WAYPOINTS)) {
        db.createObjectStore(STORE_WAYPOINTS, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return dbPromise;
}

export function tileKey(styleId: MapStyleId, z: number, x: number, y: number): string {
  return `${styleId}/${z}/${x}/${y}`;
}

export function lngToTileX(lng: number, zoom: number): number {
  const n = Math.pow(2, zoom);
  return Math.max(0, Math.min(n - 1, Math.floor(((lng + 180) / 360) * n)));
}

export function latToTileY(lat: number, zoom: number): number {
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const n = Math.pow(2, zoom);
  const y = Math.floor(
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n
  );
  return Math.max(0, Math.min(n - 1, y));
}

export function enumerateTilesForBounds(
  bounds: GeoBounds,
  minZoom: number,
  maxZoom: number,
  maxTilesLimit = 2500
): { tiles: TileCoord[]; truncated: boolean; totalEstimated: number } {
  const tiles: TileCoord[] = [];
  let totalEstimated = 0;

  for (let z = minZoom; z <= maxZoom; z++) {
    const xMin = lngToTileX(bounds.west, z);
    const xMax = lngToTileX(bounds.east, z);
    const yMin = latToTileY(bounds.north, z);
    const yMax = latToTileY(bounds.south, z);

    const countZ = (Math.max(0, xMax - xMin + 1)) * (Math.max(0, yMax - yMin + 1));
    totalEstimated += countZ;

    if (tiles.length < maxTilesLimit) {
      for (let x = xMin; x <= xMax; x++) {
        for (let y = yMin; y <= yMax; y++) {
          if (tiles.length < maxTilesLimit) {
            tiles.push({ z, x, y });
          }
        }
      }
    }
  }

  return {
    tiles,
    truncated: totalEstimated > maxTilesLimit,
    totalEstimated,
  };
}

export async function getTileBlob(
  styleId: MapStyleId,
  z: number,
  x: number,
  y: number
): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TILES, 'readonly');
    const store = tx.objectStore(STORE_TILES);
    const req = store.get(tileKey(styleId, z, x, y));
    req.onsuccess = () => {
      const result = req.result as StoredTile | undefined;
      resolve(result ? result.blob : null);
    };
    req.onerror = () => reject(req.error);
  });
}

async function getStoredTileRecord(key: string): Promise<StoredTile | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TILES, 'readonly');
    const req = tx.objectStore(STORE_TILES).get(key);
    req.onsuccess = () => resolve(req.result as StoredTile | undefined);
    req.onerror = () => reject(req.error);
  });
}

async function putStoredTileRecord(record: StoredTile): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_TILES, 'readwrite');
    tx.objectStore(STORE_TILES).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveRegionRecord(region: SavedRegion): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_REGIONS, 'readwrite');
    tx.objectStore(STORE_REGIONS).put(region);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listSavedRegions(): Promise<SavedRegion[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_REGIONS, 'readonly');
    const req = tx.objectStore(STORE_REGIONS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedRegion[]) || [];
      items.sort((a, b) => b.downloadedAt - a.downloadedAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSavedRegion(regionId: string): Promise<void> {
  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([STORE_REGIONS, STORE_TILES], 'readwrite');
    tx.objectStore(STORE_REGIONS).delete(regionId);

    const tileStore = tx.objectStore(STORE_TILES);
    const cursorReq = tileStore.openCursor();
    cursorReq.onsuccess = () => {
      const cursor = cursorReq.result;
      if (!cursor) return;
      const record = cursor.value as StoredTile;
      if (record.regionIds.includes(regionId)) {
        const remaining = record.regionIds.filter((id) => id !== regionId);
        if (remaining.length === 0) {
          cursor.delete();
        } else {
          cursor.update({ ...record, regionIds: remaining });
        }
      }
      cursor.continue();
    };

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function downloadMapRegion(params: {
  name: string;
  styleId: MapStyleId;
  bounds: GeoBounds;
  minZoom: number;
  maxZoom: number;
  signal: AbortSignal;
  onProgress: (progress: DownloadProgress) => void;
}): Promise<SavedRegion> {
  const { name, styleId, bounds, minZoom, maxZoom, signal, onProgress } = params;
  const { tiles, truncated } = enumerateTilesForBounds(bounds, minZoom, maxZoom);
  if (truncated) {
    throw new Error('Selected area exceeds the 2,500-tile limit. Zoom in or lower the max zoom.');
  }
  if (tiles.length === 0) {
    throw new Error('No map tiles found in the selected bounding box.');
  }

  const regionId = `reg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const style = MAP_STYLES[styleId];
  let completed = 0;
  let bytesDownloaded = 0;
  let failed = 0;
  let cursorIndex = 0;

  const workerCount = Math.min(6, tiles.length);

  const worker = async () => {
    while (cursorIndex < tiles.length) {
      if (signal.aborted) {
        throw new DOMException('Download cancelled', 'AbortError');
      }
      const index = cursorIndex++;
      const tile = tiles[index];
      const key = tileKey(styleId, tile.z, tile.x, tile.y);

      try {
        const existing = await getStoredTileRecord(key);
        if (existing) {
          if (!existing.regionIds.includes(regionId)) {
            await putStoredTileRecord({
              ...existing,
              regionIds: [...existing.regionIds, regionId],
            });
          }
          bytesDownloaded += existing.sizeBytes;
        } else {
          const url = style.urlTemplate(tile.z, tile.x, tile.y);
          const response = await fetch(url, { mode: 'cors', signal });
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          const blob = await response.blob();
          bytesDownloaded += blob.size;
          await putStoredTileRecord({
            key,
            styleId,
            z: tile.z,
            x: tile.x,
            y: tile.y,
            blob,
            sizeBytes: blob.size,
            regionIds: [regionId],
          });
        }
      } catch (err) {
        if ((err as Error).name === 'AbortError') {
          throw err;
        }
        failed += 1;
      } finally {
        completed += 1;
        onProgress({
          completed,
          total: tiles.length,
          bytesDownloaded,
          failed,
        });
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (failed === tiles.length) {
    throw new Error('Failed to fetch tiles. Check your internet connection and try again.');
  }

  const region: SavedRegion = {
    id: regionId,
    name: name.trim() || 'Saved Map Area',
    styleId,
    bounds,
    minZoom,
    maxZoom,
    tileCount: tiles.length - failed,
    totalBytes: bytesDownloaded,
    downloadedAt: Date.now(),
  };

  await saveRegionRecord(region);
  return region;
}

export async function getOfflineStats(): Promise<{
  totalTiles: number;
  totalBytes: number;
  quotaBytes: number | null;
}> {
  const db = await openDB();
  const { totalTiles, totalBytes } = await new Promise<{
    totalTiles: number;
    totalBytes: number;
  }>((resolve, reject) => {
    const tx = db.transaction(STORE_TILES, 'readonly');
    const store = tx.objectStore(STORE_TILES);
    let count = 0;
    let bytes = 0;
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (!cursor) {
        resolve({ totalTiles: count, totalBytes: bytes });
        return;
      }
      const record = cursor.value as StoredTile;
      count += 1;
      bytes += record.sizeBytes || 0;
      cursor.continue();
    };
    req.onerror = () => reject(req.error);
  });

  let quotaBytes: number | null = null;
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      quotaBytes = est.quota ?? null;
    } catch {
      quotaBytes = null;
    }
  }

  return { totalTiles, totalBytes, quotaBytes };
}

export async function listWaypoints(): Promise<SavedWaypoint[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WAYPOINTS, 'readonly');
    const req = tx.objectStore(STORE_WAYPOINTS).getAll();
    req.onsuccess = () => {
      const items = (req.result as SavedWaypoint[]) || [];
      items.sort((a, b) => b.createdAt - a.createdAt);
      resolve(items);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveWaypoint(waypoint: SavedWaypoint): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WAYPOINTS, 'readwrite');
    tx.objectStore(STORE_WAYPOINTS).put(waypoint);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteWaypoint(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WAYPOINTS, 'readwrite');
    tx.objectStore(STORE_WAYPOINTS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface PlaceSearchResult {
  displayName: string;
  lat: number;
  lng: number;
  bounds: GeoBounds;
}

export async function searchPlaceOnline(query: string): Promise<PlaceSearchResult[]> {
  const q = query.trim();
  if (!q) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`;
  const res = await fetch(url, {
    headers: {
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    throw new Error('Place search failed.');
  }
  const data = (await res.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
    boundingbox: [string, string, string, string];
  }>;

  return data.map((item) => ({
    displayName: item.display_name,
    lat: parseFloat(item.lat),
    lng: parseFloat(item.lon),
    bounds: {
      south: parseFloat(item.boundingbox[0]),
      north: parseFloat(item.boundingbox[1]),
      west: parseFloat(item.boundingbox[2]),
      east: parseFloat(item.boundingbox[3]),
    },
  }));
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}
