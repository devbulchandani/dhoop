/** Calm loading, empty, and error surfaces. Only one element per required test id is rendered. */
import type { ReactNode } from "react";
import { AlertIcon, CheckIcon, CloseIcon, EmptySpotArt, InfoIcon, RefreshIcon, SunIcon } from "./Icons";

export function InitialLoading() {
  return (
    <div className="loading-state" data-testid="loading" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Loading your spots…</span>
      <div className="skeleton sk-band" aria-hidden="true">
        <span className="skeleton sk-line" style={{ width: "16%" }} />
        <span className="skeleton sk-line sk-line-xl" style={{ width: "58%" }} />
        <span className="skeleton sk-line" style={{ width: "78%" }} />
        <span className="skeleton sk-line" style={{ width: "44%" }} />
      </div>
      <div className="pair-grid skeleton-pair" aria-hidden="true">
        <div className="skeleton sk-card sk-card-chart" />
        <div className="skeleton sk-card sk-card-windows" />
      </div>
    </div>
  );
}

export function CalcSkeleton() {
  return (
    <div className="calc-loading" data-testid="calc-loading" role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">Calculating sun for this spot and date…</span>
      <div className="skeleton sk-band" aria-hidden="true">
        <span className="skeleton sk-line" style={{ width: "16%" }} />
        <span className="skeleton sk-line sk-line-xl" style={{ width: "52%" }} />
        <span className="skeleton sk-line" style={{ width: "70%" }} />
        <span className="skeleton sk-line" style={{ width: "40%" }} />
      </div>
      <div className="pair-grid skeleton-pair" aria-hidden="true">
        <div className="skeleton sk-card sk-card-chart" />
        <div className="skeleton sk-card sk-card-windows" />
      </div>
    </div>
  );
}

export interface ErrorBannerProps {
  message: string;
  retrying: boolean;
  onRetry(): void;
}

export function ErrorBanner({ message, retrying, onRetry }: ErrorBannerProps) {
  return (
    <div className="error-banner" role="alert" data-testid="error-banner">
      <span className="error-banner-icon" aria-hidden="true">
        <AlertIcon size={18} />
      </span>
      <p className="error-banner-text">{message}</p>
      <button
        type="button"
        className="btn btn-banner"
        data-testid="retry-button"
        onClick={onRetry}
        disabled={retrying}
        aria-busy={retrying || undefined}
      >
        {retrying ? (
          <>
            <span className="spinner spinner-sm" aria-hidden="true" />
            Retrying…
          </>
        ) : (
          <>
            <RefreshIcon size={15} />
            Retry
          </>
        )}
      </button>
    </div>
  );
}

export interface EmptyStateProps {
  loadingDemo: boolean;
  onLoadDemo(): void;
  onAdd(): void;
}

export function EmptyState({ loadingDemo, onLoadDemo, onAdd }: EmptyStateProps) {
  return (
    <section className="empty-state card" data-testid="empty-state" aria-labelledby="empty-title">
      <EmptySpotArt className="empty-art" />
      <p className="eyebrow">A blank patch of winter</p>
      <h2 id="empty-title" className="empty-title">
        No spots saved yet
      </h2>
      <p className="empty-copy">
        Add a balcony, terrace corner or bench. Dhoop works out when the winter sun actually reaches it — accounting
        for the building opposite.
      </p>
      <div className="empty-actions">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          data-testid="load-demo"
          onClick={onLoadDemo}
          disabled={loadingDemo}
          aria-busy={loadingDemo || undefined}
        >
          {loadingDemo ? (
            <>
              <span className="spinner spinner-sm" aria-hidden="true" />
              Loading demo spots…
            </>
          ) : (
            <>
              <SunIcon size={17} />
              Load demo spots
            </>
          )}
        </button>
        <button type="button" className="btn btn-quiet btn-lg" data-testid="empty-add-spot" onClick={onAdd}>
          Add a spot
        </button>
      </div>
      <p className="empty-note">
        Two illustrative Jaipur balconies — East and West — so you can look around first. Nothing to sign up for.
      </p>
    </section>
  );
}

export interface LoadErrorPanelProps {
  loadingDemo: boolean;
  onLoadDemo(): void;
}

/** Main-area explanation for a failed list load; Retry lives in the banner above. */
export function LoadErrorPanel({ loadingDemo, onLoadDemo }: LoadErrorPanelProps) {
  return (
    <section className="message-panel card" aria-labelledby="load-error-title">
      <span className="message-icon message-icon-alert" aria-hidden="true">
        <AlertIcon size={24} />
      </span>
      <p className="eyebrow">Off the map for a moment</p>
      <h2 id="load-error-title" className="message-title">
        We couldn’t load your spots
      </h2>
      <p className="message-copy">
        The list didn’t arrive from the server. Use <strong>Retry</strong> at the top of the page to try again, or load
        the two demo spots above your saved list.
      </p>
      <div className="message-actions">
        <button
          type="button"
          className="btn btn-primary btn-lg"
          data-testid="load-demo"
          onClick={onLoadDemo}
          disabled={loadingDemo}
          aria-busy={loadingDemo || undefined}
        >
          {loadingDemo ? (
            <>
              <span className="spinner spinner-sm" aria-hidden="true" />
              Loading demo spots…
            </>
          ) : (
            <>
              <SunIcon size={17} />
              Load demo spots
            </>
          )}
        </button>
      </div>
    </section>
  );
}

export interface SelectedErrorPanelProps {
  kind: "notfound" | "calc";
  spotName: string;
  onReload(): void;
}

export function SelectedErrorPanel({ kind, spotName, onReload }: SelectedErrorPanelProps) {
  if (kind === "notfound") {
    return (
      <section className="message-panel card" aria-labelledby="selected-error-title">
        <span className="message-icon message-icon-alert" aria-hidden="true">
          <AlertIcon size={24} />
        </span>
        <p className="eyebrow">Missing from the list</p>
        <h2 id="selected-error-title" className="message-title">
          Spot not found
        </h2>
        <p className="message-copy">
          “{spotName}” may have been removed from the shared workspace by someone else. Reload the list to see the
          spots that are still here.
        </p>
        <div className="message-actions">
          <button type="button" className="btn btn-primary btn-lg" onClick={onReload}>
            <RefreshIcon size={16} />
            Reload spots
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="message-panel card" aria-labelledby="selected-error-title">
      <span className="message-icon message-icon-alert" aria-hidden="true">
        <AlertIcon size={24} />
      </span>
      <p className="eyebrow">The calculation didn’t arrive</p>
      <h2 id="selected-error-title" className="message-title">
        We couldn’t check the sun for {spotName}
      </h2>
      <p className="message-copy">
        Your spot is safe. Use <strong>Retry</strong> at the top of the page to ask the server again for this date.
      </p>
    </section>
  );
}

/** Small non-blocking hint, e.g. same spot selected on both sides of Compare. */
export function InlineNote({ children }: { children: ReactNode }) {
  return (
    <p className="inline-note" role="status">
      <InfoIcon size={15} />
      <span>{children}</span>
    </p>
  );
}

export interface ToastData {
  id: number;
  message: string;
}

export function Toast({ toast, onDismiss }: { toast: ToastData; onDismiss(): void }) {
  return (
    <div className="toast-region" role="status" aria-live="polite" aria-atomic="true">
      <div className="toast" data-testid="toast">
        <span className="toast-icon" aria-hidden="true">
          <CheckIcon size={14} strokeWidth={2.4} />
        </span>
        <span className="toast-message">{toast.message}</span>
        <button type="button" className="toast-dismiss" aria-label="Dismiss notification" onClick={onDismiss}>
          <CloseIcon size={14} />
        </button>
      </div>
    </div>
  );
}
