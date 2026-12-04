import { useCallback, useEffect, useRef, useState } from 'react';

export interface LiveLocationFix {
  lat: number;
  lng: number;
  accuracy: number;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  source: 'gps' | 'simulated';
}

export type GpsStatus = 'idle' | 'acquiring' | 'active' | 'denied' | 'unavailable';

export function haversineDistanceMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function useLiveLocation() {
  const [fix, setFix] = useState<LiveLocationFix | null>(null);
  const [status, setStatus] = useState<GpsStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSimulating, setIsSimulating] = useState(false);
  const [isRecordingTrack, setIsRecordingTrack] = useState(false);
  const [trackPoints, setTrackPoints] = useState<Array<{ lat: number; lng: number; timestamp: number }>>([]);

  const watchIdRef = useRef<number | null>(null);
  const simIntervalRef = useRef<number | null>(null);
  const simAngleRef = useRef<number>(0);
  const simAnchorRef = useRef<{ lat: number; lng: number }>({ lat: 37.7749, lng: -122.4194 });

  const recordPointIfNeeded = useCallback(
    (nextFix: LiveLocationFix) => {
      if (!isRecordingTrack) return;
      setTrackPoints((prev) => {
        const last = prev[prev.length - 1];
        if (last && haversineDistanceMeters(last, nextFix) < 3) {
          return prev;
        }
        return [...prev, { lat: nextFix.lat, lng: nextFix.lng, timestamp: nextFix.timestamp }];
      });
    },
    [isRecordingTrack]
  );

  const stopSimulation = useCallback(() => {
    if (simIntervalRef.current !== null) {
      window.clearInterval(simIntervalRef.current);
      simIntervalRef.current = null;
    }
    setIsSimulating(false);
  }, []);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startRealGps = useCallback(() => {
    stopSimulation();
    if (!('geolocation' in navigator)) {
      setStatus('unavailable');
      setErrorMessage('Geolocation is not supported by this browser.');
      return;
    }

    stopGpsWatch();
    setStatus('acquiring');
    setErrorMessage(null);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const nextFix: LiveLocationFix = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          altitude: pos.coords.altitude,
          speed: pos.coords.speed,
          heading: pos.coords.heading,
          timestamp: pos.timestamp,
          source: 'gps',
        };
        simAnchorRef.current = { lat: nextFix.lat, lng: nextFix.lng };
        setFix(nextFix);
        setStatus('active');
        setErrorMessage(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setStatus('denied');
          setErrorMessage('Location permission denied. Enable GPS access in browser settings.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setStatus('unavailable');
          setErrorMessage('GPS signal unavailable here. Try outdoors or test with GPS Simulator.');
        } else {
          setStatus('unavailable');
          setErrorMessage('Timed out waiting for a GPS satellite fix.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 3000,
        timeout: 15000,
      }
    );
  }, [stopGpsWatch, stopSimulation]);

  const startSimulatedGps = useCallback(
    (centerLat: number, centerLng: number) => {
      stopGpsWatch();
      stopSimulation();
      simAnchorRef.current = { lat: centerLat, lng: centerLng };
      simAngleRef.current = 0;
      setIsSimulating(true);
      setStatus('active');
      setErrorMessage(null);

      const emitStep = () => {
        simAngleRef.current += 0.14;
        const radiusLat = 0.0018;
        const radiusLng = 0.0022;
        const nextLat =
          simAnchorRef.current.lat + Math.sin(simAngleRef.current) * radiusLat;
        const nextLng =
          simAnchorRef.current.lng + Math.cos(simAngleRef.current) * radiusLng;
        const heading = ((simAngleRef.current * 180) / Math.PI + 90) % 360;

        setFix({
          lat: nextLat,
          lng: nextLng,
          accuracy: 6,
          altitude: 42,
          speed: 1.8,
          heading,
          timestamp: Date.now(),
          source: 'simulated',
        });
      };

      emitStep();
      simIntervalRef.current = window.setInterval(emitStep, 1200);
    },
    [stopGpsWatch, stopSimulation]
  );

  useEffect(() => {
    if (fix) {
      recordPointIfNeeded(fix);
    }
  }, [fix, recordPointIfNeeded]);

  useEffect(() => {
    startRealGps();
    return () => {
      stopGpsWatch();
      stopSimulation();
    };
  }, [startRealGps, stopGpsWatch, stopSimulation]);

  const toggleTrackRecording = useCallback(() => {
    setIsRecordingTrack((prev) => {
      const next = !prev;
      if (next && fix) {
        setTrackPoints([{ lat: fix.lat, lng: fix.lng, timestamp: fix.timestamp }]);
      }
      return next;
    });
  }, [fix]);

  const clearTrack = useCallback(() => {
    setTrackPoints([]);
  }, []);

  const totalTrackDistance = trackPoints.reduce((acc, pt, idx) => {
    if (idx === 0) return 0;
    return acc + haversineDistanceMeters(trackPoints[idx - 1], pt);
  }, 0);

  return {
    fix,
    status,
    errorMessage,
    isSimulating,
    isRecordingTrack,
    trackPoints,
    totalTrackDistance,
    startRealGps,
    startSimulatedGps,
    stopSimulation,
    toggleTrackRecording,
    clearTrack,
  };
}
