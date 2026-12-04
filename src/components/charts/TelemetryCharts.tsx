import React from 'react';
import type { MetricSeries } from '../../types/incidentpilot';

export const MetricSeriesChart: React.FC<{ series: MetricSeries }> = ({ series }) => {
  const width = 560;
  const height = 160;
  const padX = 40;
  const padY = 20;

  const values = series.points.map((p) => p.value);
  const maxVal = Math.max(...values, series.threshold * 1.15, 1);
  const minVal = Math.min(...values, 0);
  const range = Math.max(maxVal - minVal, 1);

  const coords = series.points.map((pt, idx) => {
    const x =
      series.points.length === 1
        ? width / 2
        : padX + (idx / (series.points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((pt.value - minVal) / range) * (height - padY * 2);
    return { x, y, pt };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const thresholdY =
    height - padY - ((series.threshold - minVal) / range) * (height - padY * 2);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex items-center justify-between gap-4 mb-2">
        <div>
          <h4 className="text-sm font-semibold text-slate-900">
            {series.service} — {series.metricName}
          </h4>
          <p className="text-xs text-slate-500">
            Threshold: <span className="font-mono">{series.threshold} {series.unit}</span> ·{' '}
            {series.isSampleData ? 'Sample Telemetry' : 'Connected Telemetry'}
          </p>
        </div>
        <div className="text-right">
          <span className="text-xs text-slate-500">Peak</span>
          <div className="text-sm font-mono font-semibold text-slate-900">
            {Math.max(...values)} {series.unit}
          </div>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-40 overflow-visible"
        role="img"
        aria-label={`${series.metricName} time series`}
      >
        {/* Phase background shading */}
        {coords.map((c, idx) => {
          if (idx === coords.length - 1) return null;
          const next = coords[idx + 1];
          const fill =
            c.pt.phase === 'during'
              ? 'rgba(220, 38, 38, 0.06)'
              : c.pt.phase === 'after'
              ? 'rgba(22, 163, 74, 0.06)'
              : 'rgba(148, 163, 184, 0.05)';
          return (
            <rect
              key={`bg-${idx}`}
              x={c.x}
              y={padY}
              width={Math.max(next.x - c.x, 1)}
              height={height - padY * 2}
              fill={fill}
            />
          );
        })}

        {/* Threshold dashed line */}
        <line
          x1={padX}
          y1={thresholdY}
          x2={width - padX}
          y2={thresholdY}
          stroke="#d97706"
          strokeDasharray="4 4"
          strokeWidth="1.2"
        />
        <text x={width - padX} y={thresholdY - 4} textAnchor="end" className="fill-amber-700 text-[10px] font-mono">
          SLO {series.threshold}{series.unit}
        </text>

        {/* Data line */}
        <polyline fill="none" stroke="#0f172a" strokeWidth="2" points={polylinePoints} />

        {/* Points and labels */}
        {coords.map((c, idx) => (
          <g key={`pt-${idx}`}>
            <circle
              cx={c.x}
              cy={c.y}
              r={c.pt.isAnomaly ? 4.5 : 3}
              fill={c.pt.isAnomaly ? '#dc2626' : '#0f172a'}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
            <text
              x={c.x}
              y={height - 4}
              textAnchor="middle"
              className="fill-slate-500 text-[10px] font-mono"
            >
              {c.pt.timestamp}
            </text>
          </g>
        ))}

        {/* Y-axis bounds */}
        <text x={padX - 6} y={padY + 4} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
          {Math.round(maxVal)}
        </text>
        <text x={padX - 6} y={height - padY} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
          {Math.round(minVal)}
        </text>
      </svg>

      <div className="mt-2 flex items-center gap-4 text-xs text-slate-600">
        <span>Before incident: neutral band</span>
        <span aria-hidden="true">·</span>
        <span className="text-red-700">During incident: shaded red · red anomaly points</span>
        <span aria-hidden="true">·</span>
        <span className="text-emerald-700">After recovery: shaded green</span>
      </div>
    </div>
  );
};
