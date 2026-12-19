/**
 * Per-spot sun calculation cache. Every card, the main view and Compare read
 * from the same server responses; requests are de-duplicated by a signature of
 * the spot's geometry + date, and stale responses are ignored by token.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Spot, SunCalculation } from "../../shared/types";
import { ApiRequestError, getSun, isAbortError, toApiError } from "../api";

export interface CalcEntry {
  sig: string;
  date: string;
  calc: SunCalculation | null;
  loading: boolean;
  error: ApiRequestError | null;
}

export interface CalcStatus {
  status: "loading" | "ready" | "error";
  calc: SunCalculation | null;
  error: ApiRequestError | null;
  refreshing: boolean;
}

export interface SunCalcsController {
  entries: Record<string, CalcEntry>;
  /** User-driven retry: shows loading and replaces any error for this spot/date. */
  retry(spot: Spot): void;
  /** Background refresh for a live "today" view; never clears good data. */
  refreshSilent(spot: Spot): void;
  forget(spotId: string): void;
}

export function makeSpotSig(spot: Spot, date: string): string {
  return [
    date,
    spot.latitude,
    spot.longitude,
    spot.timezone,
    spot.facingAzimuthDeg,
    spot.obstructionDistanceM,
    spot.obstructionHeightM,
  ].join("|");
}

export function calcStateFor(entry: CalcEntry | undefined, date: string): CalcStatus {
  if (!entry || entry.date !== date) {
    return { status: "loading", calc: null, error: null, refreshing: false };
  }
  if (entry.calc) {
    return { status: "ready", calc: entry.calc, error: null, refreshing: entry.loading };
  }
  if (entry.error) {
    return { status: "error", calc: null, error: entry.error, refreshing: false };
  }
  return { status: "loading", calc: null, error: null, refreshing: false };
}

type FetchKind = "load" | "retry" | "silent";

export function useSunCalcs(spots: Spot[] | null, date: string): SunCalcsController {
  const [entries, setEntries] = useState<Record<string, CalcEntry>>({});
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  const dateRef = useRef(date);
  dateRef.current = date;

  const sigRef = useRef<Record<string, string>>({});
  const seqRef = useRef<Record<string, number>>({});
  const controllersRef = useRef<Record<string, AbortController | null>>({});
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      for (const controller of Object.values(controllersRef.current)) controller?.abort();
    };
  }, []);

  const fetchFor = useCallback((spot: Spot, forDate: string, kind: FetchKind) => {
    const spotId = spot.spotId;
    const sig = makeSpotSig(spot, forDate);
    sigRef.current[spotId] = sig;

    controllersRef.current[spotId]?.abort();
    const controller = new AbortController();
    controllersRef.current[spotId] = controller;

    const token = (seqRef.current[spotId] ?? 0) + 1;
    seqRef.current[spotId] = token;

    if (kind !== "silent") {
      setEntries((prev) => {
        const previous = prev[spotId];
        const keepCalc = previous && previous.sig === sig ? previous.calc : null;
        return {
          ...prev,
          [spotId]: { sig, date: forDate, calc: keepCalc, loading: true, error: null },
        };
      });
    }

    getSun(spotId, forDate, controller.signal)
      .then((calc) => {
        if (!mountedRef.current || seqRef.current[spotId] !== token) return;
        setEntries((prev) => ({
          ...prev,
          [spotId]: { sig, date: forDate, calc, loading: false, error: null },
        }));
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || seqRef.current[spotId] !== token || isAbortError(error)) return;
        if (kind === "silent") return;
        setEntries((prev) => ({
          ...prev,
          [spotId]: { sig, date: forDate, calc: null, loading: false, error: toApiError(error) },
        }));
      });
  }, []);

  // Drive loads whenever the spot list identity or the selected date changes.
  useEffect(() => {
    if (!spots) return;
    for (const spot of spots) {
      const sig = makeSpotSig(spot, date);
      if (sigRef.current[spot.spotId] !== sig) fetchFor(spot, date, "load");
    }
  }, [spots, date, fetchFor]);

  const retry = useCallback(
    (spot: Spot) => {
      fetchFor(spot, dateRef.current, "retry");
    },
    [fetchFor],
  );

  const refreshSilent = useCallback(
    (spot: Spot) => {
      const existing = entriesRef.current[spot.spotId];
      const forDate = dateRef.current;
      // Only refresh data we already have for this exact date; a first load stays a
      // normal loading request driven by the effect above.
      const entry = existing;
      if (!entry || entry.date !== forDate || entry.loading) return;
      const sig = makeSpotSig(spot, forDate);
      if (entry.sig !== sig) return;
      fetchFor(spot, forDate, "silent");
    },
    [fetchFor],
  );

  const forget = useCallback((spotId: string) => {
    controllersRef.current[spotId]?.abort();
    controllersRef.current[spotId] = null;
    delete sigRef.current[spotId];
    seqRef.current[spotId] = (seqRef.current[spotId] ?? 0) + 1;
    setEntries((prev) => {
      if (!(spotId in prev)) return prev;
      const next = { ...prev };
      delete next[spotId];
      return next;
    });
  }, []);

  return { entries, retry, refreshSilent, forget };
}
