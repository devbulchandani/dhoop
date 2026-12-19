/** Hand-drawn inline SVG icons and the Dhoop sun/compass mark. No icon dependency. */
import type { ReactNode, SVGProps } from "react";

export type IconProps = Omit<SVGProps<SVGSVGElement>, "children"> & { size?: number };

function Icon({ size = 18, children, className, ...rest }: IconProps & { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={className ? `icon ${className}` : "icon"}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** The Dhoop mark: a compass ring with a rising winter sun over a horizon. */
export function LogoMark({ size = 38, className, ...rest }: IconProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      role="img"
      aria-label="Dhoop sun compass mark"
      className={className ? `logo-mark ${className}` : "logo-mark"}
      {...rest}
    >
      <circle cx="22" cy="22" r="20.4" fill="#FBF8F1" stroke="#1F2933" strokeOpacity="0.18" strokeWidth="1" />
      <g stroke="#1F2933" strokeOpacity="0.5" strokeWidth="1" strokeLinecap="round">
        <path d="M22 2.4v2.4" />
        <path d="M33.8 6.1l-1.2 2.1" />
        <path d="M41.6 22h-2.4" />
        <path d="M33.8 37.9l-1.2-2.1" />
        <path d="M22 41.6v-2.4" />
        <path d="M10.2 37.9l1.2-2.1" />
        <path d="M2.4 22h2.4" />
        <path d="M10.2 6.1l1.2 2.1" />
      </g>
      <path d="M8.5 29.2h27" stroke="#1F2933" strokeOpacity="0.72" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M11.4 32.6h21.2" stroke="#1F2933" strokeOpacity="0.2" strokeWidth="1" strokeLinecap="round" />
      <g stroke="#C96C08" strokeWidth="1.6" strokeLinecap="round">
        <path d="M22 10.6v3" />
        <path d="M15.4 13.2l2.1 2.1" />
        <path d="M28.6 13.2l-2.1 2.1" />
        <path d="M11.3 20.2h3" />
        <path d="M32.7 20.2h-3" />
      </g>
      <circle cx="22" cy="22.9" r="4.7" fill="#E58A1F" />
      <circle cx="22" cy="22.9" r="4.7" stroke="#B45F05" strokeOpacity="0.55" strokeWidth="0.9" />
      <circle cx="20.3" cy="21.2" r="1.2" fill="#FBE7C4" fillOpacity="0.85" />
    </svg>
  );
}

export function SunIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="3.9" fill="currentColor" fillOpacity="0.2" />
      <path d="M12 2.7v2.5" />
      <path d="M12 18.8v2.5" />
      <path d="M2.7 12h2.5" />
      <path d="M18.8 12h2.5" />
      <path d="M5.4 5.4l1.8 1.8" />
      <path d="M16.8 16.8l1.8 1.8" />
      <path d="M18.6 5.4l-1.8 1.8" />
      <path d="M7.2 16.8l-1.8 1.8" />
    </Icon>
  );
}

/** Shade: the sun's disc sits behind a tall blocking wall. */
export function ShadeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4 20h16" />
      <path d="M15.2 20V5.4h4.6V20" />
      <path d="M15.2 9.2h4.6" />
      <circle cx="8.3" cy="15.3" r="3.1" fill="currentColor" fillOpacity="0.18" />
      <path d="M8.3 8.6v1.9" />
      <path d="M3.9 11.5l1.3 1" />
      <path d="M12.7 11.5l-1.3 1" />
    </Icon>
  );
}

/** Night: a crescent moon with a small star. */
export function MoonIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19.6 14.5A7.9 7.9 0 0 1 9.5 4.4a6.5 6.5 0 1 0 10.1 10.1Z" fill="currentColor" fillOpacity="0.12" />
      <path d="M17.6 5.2v2.2" />
      <path d="M16.5 6.3h2.2" />
    </Icon>
  );
}

export function SunriseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 18h18" />
      <path d="M7.2 18a4.8 4.8 0 0 1 9.6 0" />
      <path d="M12 7.2v3.4" />
      <path d="M9.6 9.3L12 6.9l2.4 2.4" />
      <path d="M4.4 14.2l1.9 1.1" />
      <path d="M19.6 14.2l-1.9 1.1" />
    </Icon>
  );
}

export function SunsetIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 18h18" />
      <path d="M7.2 18a4.8 4.8 0 0 1 9.6 0" />
      <path d="M12 10.6V7.2" />
      <path d="M9.6 8.5L12 10.9l2.4-2.4" />
      <path d="M4.4 14.2l1.9 1.1" />
      <path d="M19.6 14.2l-1.9 1.1" />
    </Icon>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M14.5 5.5L8 12l6.5 6.5" />
    </Icon>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9.5 5.5L16 12l-6.5 6.5" />
    </Icon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5.5 9.5L12 16l6.5-6.5" />
    </Icon>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 5.5v13" />
      <path d="M5.5 12h13" />
    </Icon>
  );
}

export function PencilIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 19.5l1-4.2L15.8 5a1.7 1.7 0 0 1 2.4 0l.8.8a1.7 1.7 0 0 1 0 2.4L8.7 18.5l-4.2 1Z" />
      <path d="M14 6.8l3.2 3.2" />
    </Icon>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 7h15" />
      <path d="M9.3 7V4.8h5.4V7" />
      <path d="M6.6 7l.9 12.2h9l.9-12.2" />
      <path d="M10.2 10.6v5.2" />
      <path d="M13.8 10.6v5.2" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l12 12" />
      <path d="M18 6L6 18" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M5 12.8l4.4 4.4L19 7.5" />
    </Icon>
  );
}

export function AlertIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 4.2L21 19.4H3L12 4.2Z" />
      <path d="M12 9.7v4.4" />
      <path d="M12 16.8v.2" />
    </Icon>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M19.8 4.6v4.2h-4.2" />
    </Icon>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="3.8" y="5.4" width="16.4" height="14.8" rx="2.4" />
      <path d="M3.8 10h16.4" />
      <path d="M8.2 3.4v3.6" />
      <path d="M15.8 3.4v3.6" />
    </Icon>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 7.4V12l3.1 1.9" />
    </Icon>
  );
}

export function CompassIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M15.4 8.6l-1.9 4.9-4.9 1.9 1.9-4.9 4.9-1.9Z" />
      <circle cx="12" cy="12" r="0.7" fill="currentColor" />
    </Icon>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M3.6 12h16.8" />
      <path d="M12 3.4c2.3 2.4 3.5 5.3 3.5 8.6s-1.2 6.2-3.5 8.6c-2.3-2.4-3.5-5.3-3.5-8.6S9.7 5.8 12 3.4Z" />
    </Icon>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="12" cy="12" r="8.6" />
      <path d="M12 11v5" />
      <path d="M12 7.8v.2" />
    </Icon>
  );
}

/** Compass dial + quick N/E/S/W buttons used by the editor. */
export function CompassDial({ facing, size = 66 }: { facing: number; size?: number }) {
  const rotation = Number.isFinite(facing) ? facing : 0;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 66 66"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="compass-dial"
    >
      <circle cx="33" cy="33" r="29.5" fill="#FBF8F1" stroke="#DDD4C4" strokeWidth="1" />
      <circle cx="33" cy="33" r="23" fill="none" stroke="#1F2933" strokeOpacity="0.1" strokeWidth="1" strokeDasharray="1.5 4" />
      <g stroke="#1F2933" strokeOpacity="0.55" strokeWidth="1.4" strokeLinecap="round">
        <path d="M33 3.5v4" />
        <path d="M62.5 33h-4" />
        <path d="M33 62.5v-4" />
        <path d="M3.5 33h4" />
      </g>
      <text x="33" y="14.4" textAnchor="middle" fontSize="8" fontFamily="'DM Sans Variable', sans-serif" fontWeight="700" fill="#55616A">
        N
      </text>
      <g transform={`rotate(${rotation} 33 33)`}>
        <path d="M33 10.5L38.2 35.2L33 31.6L27.8 35.2L33 10.5Z" fill="#D97706" />
        <path d="M33 55.5L27.8 35.2L33 38.2L38.2 35.2L33 55.5Z" fill="#24313A" fillOpacity="0.82" />
        <circle cx="33" cy="33" r="3" fill="#FBF8F1" stroke="#1F2933" strokeWidth="1.3" />
      </g>
    </svg>
  );
}

/** Small orientation glyph for compare cards: a compass needle pointing to the facing. */
export function OrientationGlyph({ facing, size = 46 }: { facing: number; size?: number }) {
  const rotation = Number.isFinite(facing) ? ((facing % 360) + 360) % 360 : 0;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 46 46"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="orientation-glyph"
    >
      <circle cx="23" cy="23" r="21" fill="#FBF8F1" stroke="#DDD4C4" strokeWidth="1" />
      <g stroke="#1F2933" strokeOpacity="0.42" strokeWidth="1.2" strokeLinecap="round">
        <path d="M23 3v3.4" />
        <path d="M43 23h-3.4" />
        <path d="M23 43v-3.4" />
        <path d="M3 23h3.4" />
      </g>
      <g transform={`rotate(${rotation} 23 23)`}>
        <path d="M23 8.2L28.1 25.6L23 22.6L17.9 25.6L23 8.2Z" fill="#D97706" />
        <circle cx="23" cy="23" r="2.3" fill="#24313A" />
      </g>
    </svg>
  );
}

/** Decorative concentric arcs used behind the status band. */
export function StatusRings({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 260 260"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <circle cx="130" cy="130" r="122" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
      <circle cx="130" cy="130" r="96" stroke="currentColor" strokeWidth="1" strokeOpacity="0.42" strokeDasharray="1.5 7" strokeLinecap="round" />
      <circle cx="130" cy="130" r="70" stroke="currentColor" strokeWidth="1" strokeOpacity="0.55" />
      <circle cx="130" cy="130" r="44" stroke="currentColor" strokeWidth="1" strokeOpacity="0.4" />
      <g stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeOpacity="0.55">
        <path d="M130 2v12" />
        <path d="M130 246v12" />
        <path d="M2 130h12" />
        <path d="M246 130h12" />
        <path d="M39.5 39.5l8.5 8.5" />
        <path d="M212 212l8.5 8.5" />
        <path d="M220.5 39.5l-8.5 8.5" />
        <path d="M48 212l-8.5 8.5" />
      </g>
      <circle cx="130" cy="130" r="12" fill="currentColor" fillOpacity="0.55" />
    </svg>
  );
}

/** Small angled-wall glyph for the obstruction readout. */
export function WallAngleIcon({ size = 34 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 34 34"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className="wall-angle-icon"
    >
      <rect x="21" y="5" width="7" height="24" rx="1.2" fill="#24313A" fillOpacity="0.12" stroke="#24313A" strokeWidth="1.3" />
      <path d="M3 27h27" stroke="#24313A" strokeOpacity="0.45" strokeWidth="1.2" strokeLinecap="round" />
      <circle cx="5" cy="27" r="2" fill="#1F2933" />
      <path d="M5 27L21 5" stroke="#C96C08" strokeWidth="1.4" strokeDasharray="2.5 3" strokeLinecap="round" />
      <path d="M12.3 27A8 8 0 0 0 10.2 21.4" stroke="#C96C08" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** A tiny sun+wall line illustration for empty states. */
export function EmptySpotArt({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 260 150"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M8 124h244" stroke="#1F2933" strokeOpacity="0.35" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M18 132h86" stroke="#1F2933" strokeOpacity="0.14" strokeWidth="1" strokeLinecap="round" />
      <path d="M160 132h82" stroke="#1F2933" strokeOpacity="0.14" strokeWidth="1" strokeLinecap="round" />
      <g stroke="#D97706" strokeWidth="2.2" strokeLinecap="round" strokeOpacity="0.85">
        <path d="M92 36v11" />
        <path d="M65 47l7.8 7.8" />
        <path d="M119 47l-7.8 7.8" />
        <path d="M54 74h11" />
        <path d="M119 74h11" />
      </g>
      <circle cx="92" cy="74" r="20" fill="#F6D59A" />
      <circle cx="92" cy="74" r="20" stroke="#D97706" strokeWidth="1.6" />
      <circle cx="92" cy="74" r="26" stroke="#E58A1F" strokeOpacity="0.35" strokeWidth="1" strokeDasharray="1.5 6" strokeLinecap="round" />
      <path d="M92 124V84" stroke="#D97706" strokeOpacity="0.3" strokeWidth="1.2" strokeDasharray="2 6" strokeLinecap="round" />
      <rect x="160" y="34" width="46" height="90" rx="2" fill="#FBF8F1" stroke="#24313A" strokeWidth="1.6" />
      <path d="M160 52h46M160 70h46M160 88h46M160 106h46" stroke="#24313A" strokeOpacity="0.2" strokeWidth="1" />
      <path d="M183 34v90" stroke="#24313A" strokeOpacity="0.16" strokeWidth="1" />
      <path d="M92 124L160 34" stroke="#24313A" strokeOpacity="0.45" strokeWidth="1.2" strokeDasharray="4 5" strokeLinecap="round" />
      <path d="M172 60c0-4 5-4 5 0 0 3-5 6-5 6s-5-3-5-6c0-4 5-4 5 0Z" fill="#E58A1F" fillOpacity="0.9" />
    </svg>
  );
}
