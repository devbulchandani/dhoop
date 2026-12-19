/**
 * Debounced live preview for the spot editor. One request per 160 ms quiet
 * period; stale responses and in-flight requests are abandoned via sequence
 * tokens and AbortController.
 */
import { useEffect, useRef, useState } from "react";
import type { SunCalculation } from "../../shared/types";
import { isAbortError, previewSun, toApiError, type ApiRequestError, type PreviewRequestBody } from "../api";

export interface PreviewState {
  status: "idle" | "loading" | "ready" | "error";
  calc: SunCalculation | null;
  error: ApiRequestError | null;
}

/** Parse the JSON payload built by previewGateKey and ask the server. */
export function useSunPreview(gateKey: string | null, date: string): PreviewState & { retry: () => void } {
  const [state, setState] = useState<PreviewState>({ status: "idle", calc: null, error: null });
  const [retryTick, setRetryTick] = useState(0);
  const seqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    const seq = ++seqRef.current;

    if (!gateKey) {
      setState({ status: "idle", calc: null, error: null });
      return;
    }

    const timer = window.setTimeout(() => {
      const controller = new AbortController();
      abortRef.current = controller;
      setState((prev) => ({ status: "loading", calc: prev.calc, error: null }));

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(gateKey) as Record<string, unknown>;
      } catch {
        setState({ status: "error", calc: null, error: null });
        return;
      }

      previewSun({ ...payload, date } as PreviewRequestBody, controller.signal)
        .then((calc) => {
          if (seq !== seqRef.current) return;
          setState({ status: "ready", calc, error: null });
        })
        .catch((error: unknown) => {
          if (seq !== seqRef.current || isAbortError(error)) return;
          setState((prev) => ({ status: "error", calc: prev.calc, error: toApiError(error) }));
        });
    }, 160);

    return () => {
      window.clearTimeout(timer);
      controllerCleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateKey, date, retryTick]);

  function controllerCleanup() {
    // Abort the request started inside the timer, if any; keep the sequence
    // guard so a late resolution can never overwrite newer state.
    abortRef.current?.abort();
  }

  return {
    ...state,
    retry: () => setRetryTick((tick) => tick + 1),
  };
}
