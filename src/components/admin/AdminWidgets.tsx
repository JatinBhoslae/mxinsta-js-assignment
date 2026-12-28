import React, { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { TrendingUp, TrendingDown } from 'lucide-react';

/** Animated count-up number. */
export const CountUp: React.FC<{ value: number; duration?: number; prefix?: string; decimals?: number }> = ({
  value,
  duration = 900,
  prefix = '',
  decimals = 0,
}) => {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(from + (value - from) * eased);
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  return (
    <span className="tabular-nums">
      {prefix}
      {display.toLocaleString(undefined, { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
    </span>
  );
};

/** Tiny inline sparkline drawn with SVG. */
export const Sparkline: React.FC<{ data: number[]; className?: string; stroke?: string }> = ({
  data,
  className,
  stroke = 'hsl(var(--primary))',
}) => {
  if (!data.length) return null;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const span = max - min || 1;
  const pts = data.map((v, i) => {
    const x = (i / Math.max(1, data.length - 1)) * 100;
    const y = 30 - ((v - min) / span) * 28;
    return `${x},${y}`;
  });
  const id = React.useId();
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className={cn('w-full h-8', className)}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.35" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,30 ${pts.join(' ')} 100,30`} fill={`url(#${id})`} />
      <polyline
        points={pts.join(' ')}
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="[stroke-dasharray:200] [stroke-dashoffset:200] animate-[dash_1.2s_ease-out_forwards]"
      />
    </svg>
  );
};

export const StatCard: React.FC<{
  label: string;
  value: number;
  prefix?: string;
  decimals?: number;
  icon: React.ElementType;
  delta?: number;
  series?: number[];
  tone?: 'default' | 'primary' | 'success' | 'warning' | 'danger';
  index?: number;
  onClick?: () => void;
}> = ({ label, value, prefix, decimals, icon: Icon, delta, series, tone = 'default', index = 0, onClick }) => {
  const tones: Record<string, string> = {
    default: 'bg-muted text-foreground',
    primary: 'bg-primary/10 text-primary',
    success: 'bg-emerald-500/10 text-emerald-500',
    warning: 'bg-amber-500/10 text-amber-500',
    danger: 'bg-destructive/10 text-destructive',
  };
  const strokes: Record<string, string> = {
    default: 'hsl(var(--muted-foreground))',
    primary: 'hsl(var(--primary))',
    success: 'hsl(160 84% 39%)',
    warning: 'hsl(38 92% 50%)',
    danger: 'hsl(var(--destructive))',
  };
  return (
    <Card
      onClick={onClick}
      style={{ animationDelay: `${index * 45}ms` }}
      className={cn(
        'p-4 relative overflow-hidden animate-fade-in transition-all duration-300',
        'hover:-translate-y-0.5 hover:shadow-lg',
        onClick && 'cursor-pointer'
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground truncate">{label}</p>
          <p className="text-2xl font-semibold mt-1">
            <CountUp value={value} prefix={prefix} decimals={decimals} />
          </p>
        </div>
        <div className={cn('w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-transform duration-300 hover:scale-110', tones[tone])}>
          <Icon className="w-4 h-4" />
        </div>
      </div>

      {typeof delta === 'number' && (
        <div className={cn('mt-2 inline-flex items-center gap-1 text-xs font-medium', delta >= 0 ? 'text-emerald-500' : 'text-destructive')}>
          {delta >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
          {Math.abs(delta).toFixed(1)}% <span className="text-muted-foreground font-normal">vs prev 7d</span>
        </div>
      )}

      {series && series.length > 1 && (
        <div className="mt-2 -mx-1 opacity-80">
          <Sparkline data={series} stroke={strokes[tone]} />
        </div>
      )}
    </Card>
  );
};

export const ProgressRow: React.FC<{ label: string; value: number; total: number; tone?: string; index?: number }> = ({
  label,
  value,
  total,
  tone = 'bg-primary',
  index = 0,
}) => {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  const [w, setW] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setW(pct), 60 + index * 70);
    return () => clearTimeout(t);
  }, [pct, index]);
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1">
        <span className="text-muted-foreground truncate">{label}</span>
        <span className="font-medium tabular-nums">{value.toLocaleString()} · {pct}%</span>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div className={cn('h-full rounded-full transition-[width] duration-700 ease-out', tone)} style={{ width: `${w}%` }} />
      </div>
    </div>
  );
};

export const LiveDot: React.FC<{ className?: string }> = ({ className }) => (
  <span className={cn('relative flex h-2 w-2', className)}>
    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
  </span>
);

export const SectionCard: React.FC<{
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
  index?: number;
}> = ({ title, subtitle, right, className, children, index = 0 }) => (
  <Card
    style={{ animationDelay: `${index * 60}ms` }}
    className={cn('p-4 animate-fade-in transition-shadow duration-300 hover:shadow-md', className)}
  >
    <div className="flex items-start justify-between gap-3 mb-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
    {children}
  </Card>
);
