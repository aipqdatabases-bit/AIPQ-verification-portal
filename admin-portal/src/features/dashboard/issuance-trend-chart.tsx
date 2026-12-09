"use client";

import { useId, useState } from "react";
import type { IssuanceTrendPoint } from "@/domain/live";

function niceAxisMax(maxValue: number) {
  if (maxValue <= 4) return 4;
  const rawStep = maxValue / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const residual = rawStep / magnitude;
  const niceStep = residual <= 1 ? 1 : residual <= 1.25 ? 1.25 : residual <= 2 ? 2 : residual <= 2.5 ? 2.5 : residual <= 5 ? 5 : 10;
  return Math.ceil(niceStep * magnitude) * 4;
}

type Coordinate = { x: number; y: number };

function monotonePath(points: Coordinate[], baselineY: number) {
  if (points.length === 0) return "";
  if (points.length === 1) {
    const [{ x, y }] = points;
    return `M ${x.toFixed(1)} ${y.toFixed(1)}`;
  }

  const slopes: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const dx = points[i + 1].x - points[i].x;
    slopes.push(dx === 0 ? 0 : (points[i + 1].y - points[i].y) / dx);
  }

  const tangents: number[] = [slopes[0]];
  for (let i = 1; i < points.length - 1; i++) {
    if (slopes[i - 1] * slopes[i] <= 0) {
      tangents.push(0);
    } else {
      tangents.push((slopes[i - 1] + slopes[i]) / 2);
    }
  }
  tangents.push(slopes[slopes.length - 1]);

  for (let i = 0; i < slopes.length; i++) {
    if (slopes[i] === 0) {
      tangents[i] = 0;
      tangents[i + 1] = 0;
    } else {
      const a = tangents[i] / slopes[i];
      const b = tangents[i + 1] / slopes[i];
      const norm = Math.hypot(a, b);
      if (norm > 3) {
        const scale = 3 / norm;
        tangents[i] = scale * a * slopes[i];
        tangents[i + 1] = scale * b * slopes[i];
      }
    }
  }

  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const dx = (p1.x - p0.x) / 3;
    const c1y = Math.min(baselineY, p0.y + tangents[i] * dx);
    const c2y = Math.min(baselineY, p1.y - tangents[i + 1] * dx);
    d += ` C ${(p0.x + dx).toFixed(1)} ${c1y.toFixed(1)}, ${(p1.x - dx).toFixed(1)} ${c2y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

export function IssuanceTrendChart({ points }: { points: IssuanceTrendPoint[] | null }) {
  const gradientId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  if (!points) {
    return <div className="dash-unavailable-box">Data not available</div>;
  }

  if (points.length === 0) {
    return <div className="dash-unavailable-box">Data not available</div>;
  }

  const width = 540;
  const height = 205;
  const padLeft = 44;
  const padRight = 24;
  const padTop = 36;
  const padBottom = 28;
  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;
  const baselineY = padTop + plotHeight;

  const maxCount = Math.max(...points.map((point) => point.count), 0);
  const yMax = niceAxisMax(maxCount);
  const ticks = [0, 1, 2, 3, 4].map((step) => Math.round((yMax / 4) * step));

  const coords = points.map((point, index) => {
    const x = points.length === 1
      ? padLeft + plotWidth / 2
      : padLeft + (index / (points.length - 1)) * plotWidth;
    const ratio = yMax > 0 ? point.count / yMax : 0;
    const y = baselineY - ratio * plotHeight;
    return { ...point, x, y, index };
  });

  const linePath = monotonePath(coords, baselineY);
  const areaPath = coords.length > 1
    ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${baselineY.toFixed(1)} L ${coords[0].x.toFixed(1)} ${baselineY.toFixed(1)} Z`
    : "";

  const activeIndex = hoveredIndex !== null && hoveredIndex < coords.length
    ? hoveredIndex
    : coords.length - 1;
  const activePoint = coords[activeIndex];
  const labelStride = points.length > 8 ? 2 : 1;

  return (
    <div className="trend-chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="trend-chart-svg"
        role="img"
        aria-label={`Monthly certificates issued chart showing ${points.length} ${points.length === 1 ? "month" : "months"}`}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4f83c4" stopOpacity="0.30" />
            <stop offset="85%" stopColor="#8cb4e2" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {ticks.map((tick, index) => {
          const y = baselineY - (index / 4) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke={index === 0 ? "#d9e1ec" : "#edf1f7"}
                strokeWidth="1"
              />
              <text
                x={padLeft - 10}
                y={y + 4}
                textAnchor="end"
                className="trend-axis-label"
              >
                {tick.toLocaleString("en-GB")}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#163158"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((point) => {
          const isActive = point.index === activeIndex;
          const showLabel = point.index % labelStride === 0 || point.index === coords.length - 1;
          return (
            <g key={point.month}>
              {showLabel && (
                <text
                  x={point.x}
                  y={height - 7}
                  textAnchor="middle"
                  className={`trend-axis-label${isActive ? " is-active" : ""}`}
                >
                  {point.label}
                </text>
              )}
              <circle
                cx={point.x}
                cy={point.y}
                r={isActive ? 5 : 4}
                fill="#ffffff"
                stroke="#163158"
                strokeWidth={isActive ? 2.6 : 2.1}
              />
              <circle
                cx={point.x}
                cy={point.y}
                r={14}
                fill="transparent"
                className="trend-hit-target"
                tabIndex={0}
                role="button"
                aria-label={`${point.fullLabel}: ${point.count.toLocaleString("en-GB")} certificates`}
                onMouseEnter={() => setHoveredIndex(point.index)}
                onMouseLeave={() => setHoveredIndex(null)}
                onFocus={() => setHoveredIndex(point.index)}
                onBlur={() => setHoveredIndex(null)}
              />
            </g>
          );
        })}

        {activePoint && (maxCount > 0 || hoveredIndex !== null) && (
          <g className="trend-callout" pointerEvents="none">
            {(() => {
              const label = activePoint.count.toLocaleString("en-GB");
              const boxWidth = Math.max(42, label.length * 8 + 20);
              const clampedX = Math.min(
                Math.max(activePoint.x, padLeft + boxWidth / 2),
                width - padRight - boxWidth / 2,
              );
              const boxY = Math.max(4, activePoint.y - 31);
              return (
                <>
                  <rect
                    x={clampedX - boxWidth / 2}
                    y={boxY}
                    width={boxWidth}
                    height={22}
                    rx={6}
                    fill="#102543"
                  />
                  <polygon
                    points={`${activePoint.x - 4},${boxY + 22} ${activePoint.x + 4},${boxY + 22} ${activePoint.x},${boxY + 27}`}
                    fill="#102543"
                  />
                  <text
                    x={clampedX}
                    y={boxY + 14.5}
                    textAnchor="middle"
                    className="trend-callout-text"
                  >
                    {label}
                  </text>
                </>
              );
            })()}
          </g>
        )}
      </svg>
      {maxCount === 0 && (
        <p className="trend-zero-note">0 certificates issued during this period</p>
      )}
    </div>
  );
}
