/**
 * Lesson-player glyphs in the YouTube / Netflix / LMS register.
 *
 * Same marks as the web player: skip-10 is a circular arrow with a number
 * inside, play/pause are filled silhouettes, fullscreen is four corners,
 * picture-in-picture is a frame with a small window — not generic undo/expand.
 */
import type { ReactNode } from "react";
import Svg, { Path, Rect, Text as SvgText } from "react-native-svg";

type Props = { size?: number; color?: string };

function box(size: number, children: ReactNode) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      {children}
    </Svg>
  );
}

export function PlaySolid({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <Path
      d="M8.15 5.28c0-.92.98-1.5 1.76-1.04l10.12 6.22c.8.49.8 1.59 0 2.08L9.91 19.76c-.78.48-1.76-.1-1.76-1.04V5.28Z"
      fill={color}
    />,
  );
}

export function PauseSolid({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <>
      <Rect x="6" y="4.75" width="4.1" height="14.5" rx="1.2" fill={color} />
      <Rect x="13.9" y="4.75" width="4.1" height="14.5" rx="1.2" fill={color} />
    </>,
  );
}

function skipBox(size: number, children: ReactNode) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48" fill="none">
      {children}
    </Svg>
  );
}

export function SkipBack10({ size = 36, color = "#fff" }: Props) {
  return skipBox(
    size,
    <>
      <Path
        d="M16 17.2A12.5 12.5 0 1 0 24 11.5"
        stroke={color}
        strokeWidth="3.1"
        strokeLinecap="round"
      />
      <Path d="M24 6.2 14.8 12.2 24 18.2V6.2Z" fill={color} />
      <SvgText
        x="24"
        y="30.5"
        textAnchor="middle"
        fill={color}
        fontSize="15"
        fontWeight="800"
      >
        10
      </SvgText>
    </>,
  );
}

export function SkipForward10({ size = 36, color = "#fff" }: Props) {
  return skipBox(
    size,
    <>
      <Path
        d="M32 17.2A12.5 12.5 0 1 1 24 11.5"
        stroke={color}
        strokeWidth="3.1"
        strokeLinecap="round"
      />
      <Path d="M24 6.2 33.2 12.2 24 18.2V6.2Z" fill={color} />
      <SvgText
        x="24"
        y="30.5"
        textAnchor="middle"
        fill={color}
        fontSize="15"
        fontWeight="800"
      >
        10
      </SvgText>
    </>,
  );
}

export function VolumeHigh({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <>
      <Path
        d="M4.2 9.1v5.8c0 .55.45 1 1 1H7.4c.2 0 .4.06.57.16l3.05 1.9c.92.57 2.13-.1 2.13-1.18V8.22c0-1.08-1.21-1.75-2.13-1.18L7.97 8.94c-.17.1-.37.16-.57.16H5.2c-.55 0-1 .45-1 1Z"
        fill={color}
      />
      <Path
        d="M16.35 8.35c1.55 1.5 1.55 5.8 0 7.3"
        stroke={color}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <Path
        d="M18.55 6.2c2.7 2.55 2.7 9.05 0 11.6"
        stroke={color}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </>,
  );
}

export function VolumeOff({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <>
      <Path
        d="M4.2 9.1v5.8c0 .55.45 1 1 1H7.4c.2 0 .4.06.57.16l3.05 1.9c.92.57 2.13-.1 2.13-1.18V8.22c0-1.08-1.21-1.75-2.13-1.18L7.97 8.94c-.17.1-.37.16-.57.16H5.2c-.55 0-1 .45-1 1Z"
        fill={color}
      />
      <Path
        d="M16.2 9.2 21 14.8M21 9.2 16.2 14.8"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </>,
  );
}

export function FullscreenEnter({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <Path
      d="M4 9.2V4.6h4.6M20 9.2V4.6h-4.6M4 14.8v4.6h4.6M20 14.8v4.6h-4.6"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />,
  );
}

export function FullscreenExit({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <Path
      d="M9.2 4v4.6H4.6M14.8 4v4.6h4.6M9.2 20v-4.6H4.6M14.8 20v-4.6h4.6"
      stroke={color}
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />,
  );
}

export function Pip({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <>
      <Rect
        x="2.6"
        y="4.4"
        width="18.8"
        height="15.2"
        rx="2.2"
        stroke={color}
        strokeWidth="1.7"
      />
      <Rect x="12.2" y="11.2" width="7.4" height="6.2" rx="1.1" fill={color} />
    </>,
  );
}

export function CaptionsCC({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <>
      <Rect
        x="2.5"
        y="5.5"
        width="19"
        height="13"
        rx="2.2"
        stroke={color}
        strokeWidth="1.7"
      />
      <Path
        d="M8.15 14.55c-1.55 0-2.55-1.12-2.55-2.55S6.6 9.45 8.15 9.45c.9 0 1.55.38 1.95.95l-1.12.78c-.22-.32-.5-.48-.86-.48-.62 0-1.08.5-1.08 1.3s.46 1.3 1.08 1.3c.38 0 .66-.16.88-.5l1.12.76c-.42.6-1.1.99-2.02.99Zm6.55 0c-1.55 0-2.55-1.12-2.55-2.55s1-2.55 2.55-2.55c.9 0 1.55.38 1.95.95l-1.12.78c-.22-.32-.5-.48-.86-.48-.62 0-1.08.5-1.08 1.3s.46 1.3 1.08 1.3c.38 0 .66-.16.88-.5l1.12.76c-.42.6-1.1.99-2.02.99Z"
        fill={color}
      />
    </>,
  );
}

export function Gear({ size = 24, color = "#fff" }: Props) {
  return box(
    size,
    <Path
      fill={color}
      d="M10.12 2.85h3.76c.4 0 .74.28.83.67l.38 1.62c.3.12.59.26.86.42l1.55-.62a.85.85 0 0 1 1.02.32l1.88 3.26a.85.85 0 0 1-.2 1.1l-1.28 1.08c.04.28.06.57.06.86s-.02.58-.06.86l1.28 1.08a.85.85 0 0 1 .2 1.1l-1.88 3.26a.85.85 0 0 1-1.02.32l-1.55-.62c-.27.16-.56.3-.86.42l-.38 1.62a.85.85 0 0 1-.83.67h-3.76a.85.85 0 0 1-.83-.67l-.38-1.62a6.3 6.3 0 0 1-.86-.42l-1.55.62a.85.85 0 0 1-1.02-.32L3.07 16.4a.85.85 0 0 1 .2-1.1l1.28-1.08A6.4 6.4 0 0 1 4.5 12c0-.29.02-.58.06-.86L3.28 10.06a.85.85 0 0 1-.2-1.1L4.96 5.7a.85.85 0 0 1 1.02-.32l1.55.62c.27-.16.56-.3.86-.42l.38-1.62c.09-.39.43-.67.83-.67ZM12 9.15A2.85 2.85 0 1 0 12 14.85 2.85 2.85 0 0 0 12 9.15Z"
    />,
  );
}
