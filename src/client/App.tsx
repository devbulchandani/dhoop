/**
 * Dhoop single-page app: warm winter editorial utility for finding when the
 * sun actually reaches a spot. All sun values come from the relative API.
 */
import { useEffect, useRef, useState } from "react";
import { DEFAULT_CITY, DEMO_SPOTS, LIMITS } from "../shared/constants";
import type { Spot } from "../shared/types";
import { ApiRequestError, createSpot, isAbortError, listSpots, toApiError } from "./api";
import { CompareSection } from "./components/CompareSection";
import { Header } from "./components/Header";
import { SkyChart } from "./components/SkyChart";
import { SpotsSidebar } from "./components/SpotsSidebar";
import { SpotEditor } from "./components/SpotEditor";
import { MethodPanel, SiteFooter } from "./components/StaticPanels";
import {
  CalcSkeleton,
  EmptyState,
  ErrorBanner,
  InitialLoading,
  LoadErrorPanel,
  SelectedErrorPanel,
  Toast,
  type ToastData,
} from "./components/States";
import { StatusBand } from "./components/StatusBand";
import { SunWindowsCard } from "./components/SunWindowsCard";
import { addDays, isValidDateString, todayInZone } from "./lib/format";
import { calcStateFor, useSunCalcs } from "./lib/useSunCalcs";

type EditorState = { mode: "create" } | { mode: "edit"; spotId: string };
type LoadError = { kind: "list" | "demo"; message: string };
type PrimaryErrorKind = "list" | "demo" | "notfound" | "calc";
interface PrimaryError {
  kind: PrimaryErrorKind;
  message: string;
}

function listErrorMessage(error: ApiRequestError): string {
  if (error.code === "NETWORK") return "We couldn’t load your spots. Check your connection and try again.";
  if (error.status >= 500) return "We couldn’t load your spots — the server had a problem. Please try again.";
  return "We couldn’t load your spots right now. Please try again.";
}

const DEMO_ERROR_MESSAGE = "We couldn’t load the demo spots. Check your connection and try again.";
const NOT_FOUND_MESSAGE = "This spot was not found. It may have been removed from the shared workspace.";

export default function App() {
  const [spots, setSpots] = useState<Spot[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [date, setDate] = useState<string>(() => todayInZone(DEFAULT_CITY.timezone));
  const dateAutoRef = useRef(true);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<LoadError | null>(null);
  const [listBusy, setListBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [toast, setToast] = useState<ToastData | null>(null);

  const editorTriggerRef = useRef<HTMLElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const spotsRef = useRef<Spot[] | null>(spots);
  spotsRef.current = spots;

  const calcs = useSunCalcs(spots, date);
  const { entries, retry, refreshSilent, forget } = calcs;

  const selectedSpot = spots?.find((spot) => spot.spotId === selectedId) ?? null;
  const selectedEntry = selectedSpot ? entries[selectedSpot.spotId] : undefined;
  const selectedState = calcStateFor(selectedEntry, date);
  const populated = spots !== null && spots.length > 0;
  const dateIsToday = date === todayInZone(selectedSpot?.timezone ?? DEFAULT_CITY.timezone);

  let primaryError: PrimaryError | null = null;
  if (loadError) {
    primaryError = { kind: loadError.kind, message: loadError.message };
  } else if (selectedState.status === "error" && selectedState.error) {
    if (selectedState.error.status === 404) {
      primaryError = { kind: "notfound", message: NOT_FOUND_MESSAGE };
    } else {
      primaryError = {
        kind: "calc",
        message: `We couldn’t check the sun for ${selectedSpot?.name ?? "this spot"} right now. Please try again.`,
      };
    }
  }

  /* ------------------------------ toast & focus helpers ------------------------------ */

  function showToast(message: string) {
    setToast({ id: Date.now(), message });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4200);
  }

  function dismissToast() {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = null;
    setToast(null);
  }

  /** Close the editor and give focus back to its trigger (or the next sensible control). */
  function finishEditor() {
    setEditor(null);
    requestAnimationFrame(() => {
      const trigger = editorTriggerRef.current;
      editorTriggerRef.current = null;
      if (trigger && trigger.isConnected) {
        trigger.focus({ preventScroll: true });
        return;
      }
      const target =
        document.querySelector<HTMLElement>('[data-testid="spot-card"][data-selected="true"] .spot-select') ??
        document.querySelector<HTMLElement>('[data-testid="spot-card"] .spot-select') ??
        document.querySelector<HTMLElement>('[data-testid="add-spot"]') ??
        document.querySelector<HTMLElement>('[data-testid="load-demo"]');
      target?.focus({ preventScroll: true });
    });
  }

  function openEditor(next: EditorState) {
    if (next.mode === "create" && spots !== null && spots.length >= LIMITS.MAX_SPOTS) return;
    const active = document.activeElement;
    editorTriggerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setEditor(next);
  }

  function handleAddSpot() {
    openEditor({ mode: "create" });
  }

  function handleEditSpot(spotId: string) {
    if (spots && !spots.some((spot) => spot.spotId === spotId)) return;
    openEditor({ mode: "edit", spotId });
  }

  function handleCloseEditor() {
    finishEditor();
  }

  /* ------------------------------ list state helpers ------------------------------ */

  function applyLoadedList(list: Spot[], preferId?: string | null) {
    setSpots(list);
    setSelectedId((prev) => {
      const wanted = preferId ?? prev;
      if (wanted && list.some((spot) => spot.spotId === wanted)) return wanted;
      return list[0]?.spotId ?? null;
    });
    if (dateAutoRef.current) setDate(todayInZone(list[0]?.timezone ?? DEFAULT_CITY.timezone));
  }

  function handleSpotSaved(saved: Spot, mode: "create" | "edit") {
    setSpots((prev) => {
      const list = prev ?? [];
      if (mode === "create") return [...list, saved];
      return list.map((spot) => (spot.spotId === saved.spotId ? saved : spot));
    });
    if (mode === "create") setSelectedId(saved.spotId);
    showToast(mode === "create" ? `Added “${saved.name}”.` : `Saved “${saved.name}”.`);
    finishEditor();
  }

  function handleSpotDeleted(deletedId: string, name: string) {
    const list = spotsRef.current ?? [];
    const index = list.findIndex((spot) => spot.spotId === deletedId);
    const next = list.filter((spot) => spot.spotId !== deletedId);
    setSpots(next);
    setSelectedId((prevSelected) => {
      if (prevSelected !== deletedId) return prevSelected;
      const nextSelected = next[Math.min(Math.max(index, 0), next.length - 1)] ?? null;
      return nextSelected?.spotId ?? null;
    });
    forget(deletedId);
    showToast(`Deleted “${name}”.`);
    finishEditor();
  }

  /* ------------------------------ effects: initial load & selection ------------------------------ */

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    (async () => {
      try {
        const list = await listSpots(controller.signal);
        if (cancelled) return;
        applyLoadedList(list);
        setLoadError(null);
      } catch (error) {
        if (cancelled || isAbortError(error)) return;
        setLoadError({ kind: "list", message: listErrorMessage(toApiError(error)) });
      } finally {
        if (!cancelled) setInitialLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // Runs once on mount; helpers only call stable setters / read refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Settle selection whenever the list changes (e.g. the chosen spot disappears).
  useEffect(() => {
    if (!spots) return;
    if (spots.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !spots.some((spot) => spot.spotId === selectedId)) {
      setSelectedId(spots[0].spotId);
    }
  }, [spots, selectedId]);

  // Keep live "today" values fresh without flicker; only for today's spots in view.
  useEffect(() => {
    function refreshTodaySpots() {
      if (document.visibilityState !== "visible") return;
      const list = spots ?? [];
      const fresh: Spot[] = [];
      for (const spot of list) {
        if (spot.spotId === selectedId && date === todayInZone(spot.timezone)) fresh.push(spot);
      }
      for (const spot of list) {
        if (fresh.length >= 10) break;
        if (spot.spotId === selectedId) continue;
        if (date === todayInZone(spot.timezone)) fresh.push(spot);
      }
      for (const spot of fresh.slice(0, 10)) refreshSilent(spot);
    }

    const interval = window.setInterval(refreshTodaySpots, 60_000);
    document.addEventListener("visibilitychange", refreshTodaySpots);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshTodaySpots);
    };
  }, [spots, selectedId, date, refreshSilent]);

  // While the editor is open, lock page scroll and make the app shell inert.
  useEffect(() => {
    if (!editor) return;
    const root = document.getElementById("root");
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root?.setAttribute("inert", "");
    return () => {
      document.body.style.overflow = previousOverflow;
      root?.removeAttribute("inert");
    };
  }, [editor]);

  // Cleanup timers on unmount.
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  /* ------------------------------ date controls ------------------------------ */

  function handleDateChange(next: string) {
    if (!isValidDateString(next)) return;
    dateAutoRef.current = false;
    setDate(next);
  }

  function handlePrevDay() {
    dateAutoRef.current = false;
    setDate((current) => addDays(current, -1));
  }

  function handleNextDay() {
    dateAutoRef.current = false;
    setDate((current) => addDays(current, 1));
  }

  function handleToday() {
    const target = todayInZone(selectedSpot?.timezone ?? DEFAULT_CITY.timezone);
    dateAutoRef.current = false;
    if (target !== date) {
      setDate(target);
      return;
    }
    // Already on today: ask the server again for fresh values.
    if (selectedSpot) {
      const entry = entries[selectedSpot.spotId];
      if (entry?.error) retry(selectedSpot);
      else refreshSilent(selectedSpot);
    }
  }

  /* ------------------------------ loading actions ------------------------------ */

  async function runLoadDemo() {
    if (listBusy) return;
    setListBusy(true);
    try {
      // Read first: never duplicate spots if they already exist.
      let current: Spot[];
      try {
        current = await listSpots();
      } catch (error) {
        if (!isAbortError(error)) setLoadError({ kind: "list", message: listErrorMessage(toApiError(error)) });
        return;
      }

      let createdDemo = false;
      if (current.length === 0) {
        for (const demo of DEMO_SPOTS) {
          await createSpot({ ...demo });
        }
        createdDemo = true;
        current = await listSpots();
      }

      applyLoadedList(current);
      setLoadError(null);
      const east = current.find((spot) => spot.name === "East balcony") ?? current[0] ?? null;
      if (east) setSelectedId(east.spotId);
      showToast(createdDemo ? "Demo spots loaded." : "Spots refreshed.");
    } catch (error) {
      if (isAbortError(error)) return;
      setLoadError({ kind: "demo", message: DEMO_ERROR_MESSAGE });
      // Show any spots that were saved before the failure; keep the error visible.
      try {
        const refreshed = await listSpots();
        applyLoadedList(refreshed);
      } catch {
        /* The demo-load error remains the primary message. */
      }
    } finally {
      setListBusy(false);
    }
  }

  async function handleRetry() {
    if (retrying || listBusy || !primaryError) return;
    const error = primaryError;
    const targetSpot = selectedSpot;
    setRetrying(true);
    try {
      if (error.kind === "demo") {
        await runLoadDemo();
        return;
      }
      if (error.kind === "calc") {
        if (targetSpot) retry(targetSpot);
        return;
      }

      // "list" and "notfound": re-read the authoritative list, then retry any
      // calculations that were in an error state (404s included).
      try {
        const list = await listSpots();
        applyLoadedList(list);
        setLoadError(null);
        const retryIds = new Set<string>();
        for (const [spotId, entry] of Object.entries(entries)) {
          if (entry.error) retryIds.add(spotId);
        }
        if (error.kind === "notfound" && targetSpot) retryIds.add(targetSpot.spotId);
        for (const spot of list) {
          if (retryIds.has(spot.spotId)) retry(spot);
        }
      } catch (retryError) {
        if (!isAbortError(retryError)) {
          setLoadError({ kind: "list", message: listErrorMessage(toApiError(retryError)) });
        }
      }
    } finally {
      setRetrying(false);
    }
  }

  async function handleReloadFromPanel() {
    const targetSpot = selectedSpot;
    try {
      const list = await listSpots();
      applyLoadedList(list);
      setLoadError((prev) => (prev && prev.kind === "list" ? null : prev));
      const stillThere = targetSpot ? list.find((spot) => spot.spotId === targetSpot.spotId) : undefined;
      const errored = stillThere ? entries[stillThere.spotId]?.error : undefined;
      if (stillThere && errored) retry(stillThere);
    } catch (error) {
      if (!isAbortError(error)) setLoadError({ kind: "list", message: listErrorMessage(toApiError(error)) });
    }
  }

  function handleSelect(spotId: string) {
    if (spots && spots.some((spot) => spot.spotId === spotId)) setSelectedId(spotId);
  }

  /* ------------------------------ render ------------------------------ */

  const editorTargetSpot =
    editor && editor.mode === "edit" ? spots?.find((spot) => spot.spotId === editor.spotId) ?? null : null;
  const addDisabled = spots === null || spots.length >= LIMITS.MAX_SPOTS;
  const selectedIsNotFound = selectedState.status === "error" && selectedState.error?.status === 404;
  const bannerBusy = retrying || listBusy;

  return (
    <div className="app-shell" data-testid="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>

      <Header
        date={date}
        dateIsToday={dateIsToday}
        onPrev={handlePrevDay}
        onNext={handleNextDay}
        onDateChange={handleDateChange}
        onToday={handleToday}
      />

      {primaryError ? (
        <div className="error-banner-wrap">
          <ErrorBanner
            message={primaryError.message}
            retrying={bannerBusy}
            onRetry={() => {
              void handleRetry();
            }}
          />
        </div>
      ) : null}

      <div className="layout">
        <SpotsSidebar
          spots={spots}
          selectedId={selectedId}
          date={date}
          entries={entries}
          addDisabled={addDisabled}
          onSelect={handleSelect}
          onEdit={handleEditSpot}
          onAdd={handleAddSpot}
        />

        <div className="content-col">
          <main id="main-content" className="main" tabIndex={-1}>
            {initialLoading ? (
              <InitialLoading />
            ) : (
              <>
                {loadError && !populated ? (
                  <LoadErrorPanel
                    loadingDemo={listBusy}
                    onLoadDemo={() => {
                      void runLoadDemo();
                    }}
                  />
                ) : null}

                {!loadError && spots !== null && spots.length === 0 ? (
                  <EmptyState
                    loadingDemo={listBusy}
                    onLoadDemo={() => {
                      void runLoadDemo();
                    }}
                    onAdd={() => openEditor({ mode: "create" })}
                  />
                ) : null}

                {populated && selectedSpot ? (
                  selectedState.status === "ready" && selectedState.calc ? (
                    <>
                      <StatusBand spot={selectedSpot} calc={selectedState.calc} />
                      <div className="pair-grid">
                        <SkyChart spot={selectedSpot} calc={selectedState.calc} />
                        <SunWindowsCard spot={selectedSpot} calc={selectedState.calc} />
                      </div>
                    </>
                  ) : selectedState.status === "error" ? (
                    <SelectedErrorPanel
                      kind={selectedIsNotFound ? "notfound" : "calc"}
                      spotName={selectedSpot.name}
                      onReload={() => {
                        void handleReloadFromPanel();
                      }}
                    />
                  ) : (
                    <CalcSkeleton />
                  )
                ) : null}

                {populated && spots ? (
                  <CompareSection
                    spots={spots}
                    date={date}
                    entries={entries}
                    onRetry={(spot) => retry(spot)}
                    onAdd={handleAddSpot}
                  />
                ) : null}
              </>
            )}
          </main>

          {!initialLoading ? (
            <>
              <MethodPanel />
              <SiteFooter />
            </>
          ) : null}
        </div>
      </div>

      {editor ? (
        <SpotEditor
          key={editor.mode === "edit" ? `edit-${editor.spotId}` : "create"}
          mode={editor.mode}
          spot={editorTargetSpot}
          date={date}
          onClose={handleCloseEditor}
          onSaved={handleSpotSaved}
          onDeleted={handleSpotDeleted}
        />
      ) : null}

      {toast ? <Toast toast={toast} onDismiss={dismissToast} /> : null}
    </div>
  );
}
