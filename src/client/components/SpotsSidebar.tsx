/** "Your spots" rail: selectable cards with a sibling Edit button (never nested). */
import type { ReactNode } from "react";
import { LIMITS } from "../../shared/constants";
import type { Spot } from "../../shared/types";
import {
  facingChip,
  formatDuration,
  formatAngle,
  obstructionAngleFor,
} from "../lib/format";
import { calcStateFor, type CalcEntry } from "../lib/useSunCalcs";
import { CheckIcon, PencilIcon, PlusIcon, SunIcon } from "./Icons";

export interface SpotsSidebarProps {
  spots: Spot[] | null;
  selectedId: string | null;
  date: string;
  entries: Record<string, CalcEntry>;
  addDisabled: boolean;
  onSelect(spotId: string): void;
  onEdit(spotId: string): void;
  onAdd(): void;
}

export function SpotsSidebar({
  spots,
  selectedId,
  date,
  entries,
  addDisabled,
  onSelect,
  onEdit,
  onAdd,
}: SpotsSidebarProps) {
  const loading = spots === null;
  const count = spots?.length ?? 0;
  const atLimit = spots !== null && count >= LIMITS.MAX_SPOTS;

  return (
    <aside className="sidebar" aria-label="Your spots">
      <div className="sidebar-head">
        <div className="sidebar-title-row">
          <h2 className="sidebar-title">Your spots</h2>
          <span className="count-chip tnum" aria-label={loading ? "Loading spot count" : `${count} of ${LIMITS.MAX_SPOTS} spots`}>
            {loading ? "—" : `${count} / ${LIMITS.MAX_SPOTS}`}
          </span>
        </div>
        <button
          type="button"
          className="btn btn-sun add-spot"
          data-testid="add-spot"
          onClick={onAdd}
          disabled={addDisabled || loading}
          aria-describedby={atLimit ? "add-spot-caption" : undefined}
        >
          <PlusIcon size={17} />
          Add spot
        </button>
        {atLimit ? (
          <p id="add-spot-caption" className="sidebar-caption">
            Limit of {LIMITS.MAX_SPOTS} spots reached. Delete one to add another.
          </p>
        ) : null}
      </div>

      {loading ? (
        <div className="spot-list spot-list-skeleton" aria-hidden="true">
          <div className="skeleton sk-spot" />
          <div className="skeleton sk-spot" />
          <div className="skeleton sk-spot sk-spot-short" />
        </div>
      ) : count === 0 ? (
        <p className="sidebar-empty-note">
          No saved spots yet. Add one, or load the two demo spots to look around.
        </p>
      ) : (
        <nav className="spot-list" data-testid="spot-list" aria-label="Saved spots">
          {spots.map((spot) => (
            <SpotCard
              key={spot.spotId}
              spot={spot}
              selected={spot.spotId === selectedId}
              date={date}
              entry={entries[spot.spotId]}
              onSelect={onSelect}
              onEdit={onEdit}
            />
          ))}
        </nav>
      )}

      <p className="sidebar-foot-note">
        <span className="sidebar-foot-dot" aria-hidden="true" />
        Shared workspace — saved spots are visible to everyone here.
      </p>
    </aside>
  );
}

interface SpotCardProps {
  spot: Spot;
  selected: boolean;
  date: string;
  entry: CalcEntry | undefined;
  onSelect(spotId: string): void;
  onEdit(spotId: string): void;
}

function SpotCard({ spot, selected, date, entry, onSelect, onEdit }: SpotCardProps) {
  const state = calcStateFor(entry, date);
  const localWallAngle = obstructionAngleFor(spot.obstructionHeightM, spot.obstructionDistanceM);
  const wallDeg = state.calc ? state.calc.obstructionElevationDeg : localWallAngle;

  let sunContent: ReactNode;
  if (state.status === "ready" && state.calc) {
    sunContent = (
      <span className="spot-sun-value tnum" data-testid="spot-card-sun" data-minutes={state.calc.totalSunMinutes}>
        {formatDuration(state.calc.totalSunMinutes)}
      </span>
    );
  } else if (state.status === "error") {
    sunContent = (
      <span className="spot-sun-value spot-sun-unavailable" data-testid="spot-card-sun" data-state="error">
        Sun unavailable
      </span>
    );
  } else {
    sunContent = (
      <>
        <span className="skeleton sk-inline" aria-hidden="true" />
        <span className="sr-only">Calculating sun…</span>
      </>
    );
  }

  return (
    <div
      className={`spot-card${selected ? " is-selected" : ""}`}
      data-testid="spot-card"
      data-spot-name={spot.name}
      data-spot-id={spot.spotId}
      data-selected={selected ? "true" : "false"}
    >
      <button
        type="button"
        className="spot-select"
        aria-pressed={selected}
        onClick={() => onSelect(spot.spotId)}
      >
        <span className="spot-name-row">
          <span className="spot-name">{spot.name}</span>
          {selected ? (
            <span className="spot-check" aria-hidden="true">
              <CheckIcon size={11} strokeWidth={2.6} />
            </span>
          ) : null}
        </span>
        <span className="spot-city">{spot.cityLabel || "Custom location"}</span>
        <span className="spot-chips">
          <span className="chip chip-xs">{facingChip(spot.facingAzimuthDeg)}</span>
          <span className="chip chip-xs">
            Wall {wallDeg !== null ? `${Math.round(wallDeg)}°` : "—"}
          </span>
        </span>
        <span className="spot-sun-row">
          <SunIcon size={15} />
          {sunContent}
          <span className="spot-sun-label">direct sun</span>
        </span>
      </button>

      <button
        type="button"
        className="icon-button spot-edit"
        data-testid="spot-edit"
        aria-label={`Edit ${spot.name}`}
        title={`Edit ${spot.name}`}
        onClick={() => onEdit(spot.spotId)}
      >
        <PencilIcon size={16} />
      </button>
    </div>
  );
}
