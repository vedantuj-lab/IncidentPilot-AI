import React, { useState } from 'react';

export const SmartImage: React.FC<{
  src: string;
  alt: string;
  className?: string;
  fallbackGradient?: string;
}> = ({ src, alt, className = '', fallbackGradient = 'from-slate-900 via-indigo-950 to-slate-800' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`bg-gradient-to-br ${fallbackGradient} ${className}`}
      />
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};

export interface FeatureBannerProps {
  title: string;
  subtitle: string;
  eyebrow?: string;
  gradientClass: string;
  accentBarClass?: string;
  imageSrc?: string;
  rightSlot?: React.ReactNode;
}

export const FeatureBanner: React.FC<FeatureBannerProps> = ({
  title,
  subtitle,
  eyebrow,
  gradientClass,
  accentBarClass = 'bg-amber-400',
  imageSrc,
  rightSlot,
}) => {
  return (
    <section
      className={`relative overflow-hidden rounded-lg border border-slate-800/30 bg-gradient-to-r ${gradientClass} text-white p-5 sm:p-6 shadow-sm`}
    >
      {imageSrc && (
        <SmartImage
          src={imageSrc}
          alt={title}
          className="absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-luminosity pointer-events-none"
        />
      )}
      <div className="relative z-10 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl">
          {eyebrow && (
            <div className="flex items-center gap-2 mb-2">
              <span className={`inline-block w-2.5 h-2.5 rounded-xs ${accentBarClass}`} />
              <span className="text-[11px] font-mono uppercase tracking-wider text-white/85">
                {eyebrow}
              </span>
            </div>
          )}
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">{title}</h1>
          <p className="text-xs sm:text-sm text-white/85 mt-1 leading-relaxed">{subtitle}</p>
        </div>
        {rightSlot && <div className="flex flex-wrap items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>
    </section>
  );
};

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

export const DonutChart: React.FC<{
  title: string;
  subtitle?: string;
  segments: DonutSegment[];
  centerLabel?: string;
  centerValue?: string | number;
}> = ({ title, subtitle, segments = [], centerLabel, centerValue }) => {
  const safeSegments = segments || [];
  const total = safeSegments.reduce((sum, s) => sum + s.value, 0);
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  let cumulative = 0;

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col justify-between">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>

      {total === 0 ? (
        <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded">
          No recorded data points yet.
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-6">
          <div className="relative w-36 h-36 shrink-0">
            <svg viewBox="0 0 130 130" className="w-full h-full -rotate-90" role="img" aria-label={title}>
              <circle cx="65" cy="65" r={radius} fill="none" stroke="#f1f5f9" strokeWidth="16" />
              {segments.map((seg) => {
                if (seg.value <= 0) return null;
                const dash = (seg.value / total) * circumference;
                const offset = -cumulative * circumference;
                cumulative += seg.value / total;
                return (
                  <circle
                    key={seg.label}
                    cx="65"
                    cy="65"
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth="16"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                  />
                );
              })}
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
              <span className="text-lg font-bold text-slate-900 tabular-nums">
                {centerValue ?? total}
              </span>
              {centerLabel && (
                <span className="text-[10px] uppercase tracking-wider text-slate-500">{centerLabel}</span>
              )}
            </div>
          </div>

          <div className="flex-1 min-w-[160px] space-y-2">
            {segments.map((seg) => {
              const pct = total > 0 ? Math.round((seg.value / total) * 100) : 0;
              return (
                <div key={seg.label} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0"
                      style={{ backgroundColor: seg.color }}
                    />
                    <span className="text-slate-700 truncate">{seg.label}</span>
                  </div>
                  <span className="font-mono text-slate-900 font-medium tabular-nums shrink-0">
                    {seg.value} ({pct}%)
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export interface BarItem {
  label: string;
  value: number;
  max?: number;
  colorClass?: string;
  meta?: string;
}

export const HorizontalBarChart: React.FC<{
  title: string;
  subtitle?: string;
  items: BarItem[];
  unit?: string;
}> = ({ title, subtitle, items = [], unit = '' }) => {
  const safeItems = items || [];
  const maxVal = Math.max(...safeItems.map((i) => i.max ?? i.value), 1);

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {items.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded">
          No metrics available for this filter.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = Math.min(100, Math.max(2, Math.round((item.value / maxVal) * 100)));
            return (
              <div key={item.label}>
                <div className="flex items-center justify-between text-xs mb-1 gap-2">
                  <span className="font-medium text-slate-800 truncate">{item.label}</span>
                  <span className="font-mono text-slate-700 tabular-nums shrink-0">
                    {item.value}
                    {unit} {item.meta ? `· ${item.meta}` : ''}
                  </span>
                </div>
                <div className="h-2.5 w-full bg-slate-100 rounded-xs overflow-hidden">
                  <div
                    className={`h-full rounded-xs transition-all duration-300 ${item.colorClass || 'bg-indigo-600'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export interface TrendPoint {
  label: string;
  value: number;
}

export const TrendLineChart: React.FC<{
  title: string;
  subtitle?: string;
  points: TrendPoint[];
  strokeColor?: string;
  unit?: string;
  heightPx?: number;
}> = ({ title, subtitle, points = [], strokeColor = '#4f46e5', unit = '', heightPx = 150 }) => {
  const safePoints = points || [];
  const width = 540;
  const height = heightPx;
  const padX = 36;
  const padY = 18;
  const values = safePoints.map((p) => p.value);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const range = Math.max(maxVal - minVal, 1);

  const coords = safePoints.map((pt, idx) => {
    const x =
      safePoints.length === 1
        ? width / 2
        : padX + (idx / (safePoints.length - 1)) * (width - padX * 2);
    const y = height - padY - ((pt.value - minVal) / range) * (height - padY * 2);
    return { x, y, pt };
  });

  const linePts = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPts =
    coords.length > 0
      ? `${coords[0].x.toFixed(1)},${height - padY} ${linePts} ${coords[coords.length - 1].x.toFixed(1)},${height - padY}`
      : '';

  return (
    <div className="bg-white border border-slate-200 rounded-lg p-5">
      <div className="flex items-start justify-between gap-4 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
        </div>
        {points.length > 0 && (
          <div className="text-right">
            <span className="text-[11px] text-slate-500">Latest</span>
            <div className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
              {points[points.length - 1].value}
              {unit}
            </div>
          </div>
        )}
      </div>

      {points.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded">
          Insufficient trend points.
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible" role="img" aria-label={title}>
          <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="#e2e8f0" strokeDasharray="3 3" />
          <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#cbd5e1" />
          {areaPts && <polygon points={areaPts} fill={strokeColor} fillOpacity="0.10" />}
          {linePts && <polyline fill="none" stroke={strokeColor} strokeWidth="2.5" points={linePts} />}
          {coords.map((c, idx) => (
            <g key={idx}>
              <circle cx={c.x} cy={c.y} r="3.5" fill={strokeColor} stroke="#ffffff" strokeWidth="1.5" />
              <text x={c.x} y={height - 3} textAnchor="middle" className="fill-slate-500 text-[10px] font-mono">
                {c.pt.label}
              </text>
            </g>
          ))}
          <text x={padX - 6} y={padY + 4} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
            {Math.round(maxVal)}
            {unit}
          </text>
          <text x={padX - 6} y={height - padY} textAnchor="end" className="fill-slate-500 text-[10px] font-mono">
            {Math.round(minVal)}
            {unit}
          </text>
        </svg>
      )}
    </div>
  );
};
