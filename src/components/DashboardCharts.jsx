import React, { useState } from 'react';

/**
 * Filter any transaction list by selected date range
 */
export function filterItemsByDateRange(items = [], dateFilter = 'ALL_TIME', customStart = '', customEnd = '') {
  if (!dateFilter || dateFilter === 'ALL_TIME') return items;

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  return (items || []).filter((item) => {
    const dt = new Date(item.created_at || item.updated_at || Date.now());
    if (isNaN(dt.getTime())) return false;

    if (dateFilter === 'TODAY') {
      return dt >= startOfToday && dt <= endOfToday;
    }
    if (dateFilter === 'YESTERDAY') {
      const startYest = new Date(startOfToday);
      startYest.setDate(startYest.getDate() - 1);
      const endYest = new Date(endOfToday);
      endYest.setDate(endYest.getDate() - 1);
      return dt >= startYest && dt <= endYest;
    }
    if (dateFilter === 'LAST_7_DAYS') {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 6);
      return dt >= start && dt <= endOfToday;
    }
    if (dateFilter === 'LAST_30_DAYS') {
      const start = new Date(startOfToday);
      start.setDate(start.getDate() - 29);
      return dt >= start && dt <= endOfToday;
    }
    if (dateFilter === 'THIS_MONTH') {
      return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
    }
    if (dateFilter === 'LAST_MONTH') {
      const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return dt.getMonth() === lm.getMonth() && dt.getFullYear() === lm.getFullYear();
    }
    if (dateFilter === 'CUSTOM') {
      if (customStart) {
        const s = new Date(customStart + 'T00:00:00');
        if (dt < s) return false;
      }
      if (customEnd) {
        const e = new Date(customEnd + 'T23:59:59.999');
        if (dt > e) return false;
      }
      return true;
    }
    return true;
  });
}

/**
 * Group records into dynamic time buckets based on selected filter
 */
export function buildChartBuckets(
  items = [],
  dateFilter = 'ALL_TIME',
  customStart = '',
  customEnd = '',
  getValue = (item) => Number(item.amount || 0),
  getSecondary = () => 0
) {
  const now = new Date();
  const buckets = [];

  if (dateFilter === 'TODAY' || dateFilter === 'YESTERDAY') {
    const targetDay = new Date(now);
    if (dateFilter === 'YESTERDAY') targetDay.setDate(targetDay.getDate() - 1);
    const targetDayStr = targetDay.toDateString();
    const labels = ['12a', '3a', '6a', '9a', '12p', '3p', '6p', '9p'];
    for (let i = 0; i < 8; i++) {
      const startH = i * 3;
      const endH = startH + 3;
      buckets.push({
        label: labels[i],
        fullLabel: `${String(startH).padStart(2, '0')}:00 – ${String(endH).padStart(2, '0')}:00`,
        match: (dt) => dt.toDateString() === targetDayStr && dt.getHours() >= startH && dt.getHours() < endH
      });
    }
  } else if (dateFilter === 'LAST_7_DAYS') {
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setHours(0, 0, 0, 0);
      d.setDate(d.getDate() - i);
      const dayStr = d.toDateString();
      buckets.push({
        label: d.toLocaleDateString('en-IN', { weekday: 'short' }),
        fullLabel: d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        match: (dt) => dt.toDateString() === dayStr
      });
    }
  } else if (dateFilter === 'LAST_30_DAYS') {
    for (let i = 5; i >= 0; i--) {
      const endD = new Date(now);
      endD.setHours(23, 59, 59, 999);
      endD.setDate(endD.getDate() - i * 5);
      const startD = new Date(endD);
      startD.setHours(0, 0, 0, 0);
      startD.setDate(startD.getDate() - 4);
      const sMs = startD.getTime();
      const eMs = endD.getTime();
      buckets.push({
        label: startD.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
        fullLabel: `${startD.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} – ${endD.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}`,
        match: (dt) => dt.getTime() >= sMs && dt.getTime() <= eMs
      });
    }
  } else if (dateFilter === 'THIS_MONTH' || dateFilter === 'LAST_MONTH') {
    const targetMonthDate =
      dateFilter === 'LAST_MONTH'
        ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
        : new Date(now.getFullYear(), now.getMonth(), 1);
    const m = targetMonthDate.getMonth();
    const y = targetMonthDate.getFullYear();
    const ranges = [
      [1, 5],
      [6, 10],
      [11, 15],
      [16, 20],
      [21, 25],
      [26, 31]
    ];
    ranges.forEach(([s, e]) => {
      buckets.push({
        label: `${s}-${e}`,
        fullLabel: `Day ${s} to ${e}`,
        match: (dt) =>
          dt.getMonth() === m &&
          dt.getFullYear() === y &&
          dt.getDate() >= s &&
          dt.getDate() <= e
      });
    });
  } else if (dateFilter === 'CUSTOM' && customStart && customEnd) {
    const sTime = new Date(customStart + 'T00:00:00').getTime();
    const eTime = new Date(customEnd + 'T23:59:59').getTime();
    const span = Math.max(1, eTime - sTime);
    const steps = 7;
    const stepMs = span / steps;
    for (let i = 0; i < steps; i++) {
      const bStart = sTime + i * stepMs;
      const bEnd = i === steps - 1 ? eTime + 1 : sTime + (i + 1) * stepMs;
      const dLabel = new Date(bStart).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      buckets.push({
        label: dLabel,
        fullLabel: dLabel,
        match: (dt) => dt.getTime() >= bStart && dt.getTime() < bEnd
      });
    }
  } else {
    // ALL_TIME: Last 7 months up to current month
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const m = d.getMonth();
      const y = d.getFullYear();
      buckets.push({
        label: d.toLocaleDateString('en-IN', { month: 'short' }),
        fullLabel: d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
        match: (dt) => dt.getMonth() === m && dt.getFullYear() === y
      });
    }
  }

  return buckets.map((b) => {
    let value = 0;
    let secondary = 0;
    let count = 0;
    (items || []).forEach((item) => {
      const dt = new Date(item.created_at || item.updated_at || Date.now());
      if (!isNaN(dt.getTime()) && b.match(dt)) {
        value += Number(getValue(item) || 0);
        secondary += Number(getSecondary(item) || 0);
        count += 1;
      }
    });
    return {
      label: b.label,
      fullLabel: b.fullLabel,
      value: Number(value.toFixed(2)),
      secondary: Number(secondary.toFixed(2)),
      count
    };
  });
}

// Smooth cubic bezier path builder
function buildSmoothPath(points) {
  if (!points.length) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

/**
 * 1. Smooth Wave Area Chart (QR Approved Payment)
 */
export function WaveAreaChart({ data = [], color = '#10b981', gradId = 'qrWaveGrad' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 320;
  const h = 110;
  const padX = 14;
  const padTop = 16;
  const padBottom = 22;
  const innerH = h - padTop - padBottom;
  const innerW = w - padX * 2;

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const points = data.map((d, i) => ({
    x: padX + (data.length > 1 ? (i / (data.length - 1)) * innerW : innerW / 2),
    y: padTop + innerH - (d.value / maxVal) * (innerH * 0.85),
    ...d
  }));

  const linePath = buildSmoothPath(points);
  const areaPath = points.length
    ? `${linePath} L ${points[points.length - 1].x} ${padTop + innerH} L ${points[0].x} ${padTop + innerH} Z`
    : '';

  const activePoint = hoverIdx !== null ? points[hoverIdx] : null;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {activePoint && (
        <div
          style={{
            position: 'absolute',
            top: '-4px',
            right: '4px',
            background: 'rgba(15, 23, 42, 0.95)',
            border: `1px solid ${color}`,
            borderRadius: '8px',
            padding: '3px 8px',
            fontSize: '0.7rem',
            color: '#fff',
            pointerEvents: 'none',
            zIndex: 10
          }}
        >
          <strong>{activePoint.fullLabel}:</strong> ₹{activePoint.value.toLocaleString('en-IN')} ({activePoint.count})
        </div>
      )}
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: '125px', overflow: 'visible' }}>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.45" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Subtle baseline */}
        <line x1={padX} y1={padTop + innerH} x2={w - padX} y2={padTop + innerH} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />

        {areaPath && <path d={areaPath} fill={`url(#${gradId})`} />}
        {linePath && <path d={linePath} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" />}

        {points.map((pt, idx) => (
          <g
            key={idx}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            style={{ cursor: 'pointer' }}
          >
            <circle cx={pt.x} cy={pt.y} r={10} fill="transparent" />
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === idx ? 5 : (pt.value > 0 ? 3.2 : 2)}
              fill={hoverIdx === idx ? '#fff' : color}
              stroke={color}
              strokeWidth="2"
            />
            <text
              x={pt.x}
              y={h - 4}
              textAnchor="middle"
              fill={hoverIdx === idx ? '#fff' : '#64748b'}
              fontSize="9"
              fontWeight={hoverIdx === idx ? '700' : '500'}
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * 2. Stepped Funnel Chart (Offline Bill Payment)
 */
export function SteppedFunnelChart({ submittedCount = 0, approvedCount = 0, pendingCount = 0, rejectedCount = 0, approvedAmt = 0, chargeAmt = 0 }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const total = Math.max(1, submittedCount);
  const approvalRate = submittedCount > 0 ? Math.round((approvedCount / submittedCount) * 100) : 0;

  const tiers = [
    { label: 'Submitted', value: submittedCount, sub: `${submittedCount} Reqs`, pct: 100, color: '#f59e0b' },
    { label: 'Approved', value: approvedCount, sub: `₹${approvedAmt.toLocaleString('en-IN')}`, pct: Math.max(28, Math.round((approvedCount / total) * 100)), color: '#10b981' },
    { label: 'Pending', value: pendingCount, sub: `${pendingCount} Wait`, pct: Math.max(22, Math.round((pendingCount / total) * 100)), color: '#38bdf8' },
    { label: 'Rejected / Fee', value: rejectedCount, sub: `Fee ₹${chargeAmt.toFixed(0)}`, pct: Math.max(18, Math.round((rejectedCount / total) * 100)), color: '#f43f5e' }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', paddingTop: '0.2rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.15rem' }}>
        <span>Approval Funnel</span>
        <strong style={{ color: '#10b981' }}>{approvalRate}% Approved</strong>
      </div>
      {tiers.map((tier, idx) => (
        <div
          key={tier.label}
          onMouseEnter={() => setHoverIdx(idx)}
          onMouseLeave={() => setHoverIdx(null)}
          style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer' }}
        >
          <span style={{ width: '78px', fontSize: '0.7rem', color: hoverIdx === idx ? '#fff' : '#94a3b8', fontWeight: 600, flexShrink: 0 }}>
            {tier.label}
          </span>
          <div style={{ flex: 1, display: 'flex', justifyContent: 'center' }}>
            <div
              style={{
                width: `${tier.pct}%`,
                height: '18px',
                borderRadius: '6px',
                background: `linear-gradient(90deg, ${tier.color}cc, ${tier.color})`,
                boxShadow: hoverIdx === idx ? `0 0 12px ${tier.color}66` : 'none',
                transition: 'all 0.25s ease',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '0.66rem',
                fontWeight: 800,
                color: '#0f172a',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                padding: '0 6px'
              }}
            >
              {tier.sub}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * 3. Vertical Bar Column Chart (Live Bill Payment)
 */
export function VerticalBarChart({ data = [], color = '#6366f1', highlightColor = '#38bdf8' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 320;
  const h = 115;
  const padX = 10;
  const padTop = 16;
  const padBottom = 22;
  const innerH = h - padTop - padBottom;
  const innerW = w - padX * 2;

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const peakIdx = data.reduce((best, d, idx, arr) => (d.value > arr[best].value ? idx : best), 0);
  const slotW = innerW / Math.max(1, data.length);
  const barW = Math.min(24, Math.max(10, slotW * 0.56));

  const activeBar = hoverIdx !== null ? data[hoverIdx] : null;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {activeBar && (
        <div
          style={{
            position: 'absolute',
            top: '-4px',
            right: '4px',
            background: 'rgba(15, 23, 42, 0.95)',
            border: `1px solid ${highlightColor}`,
            borderRadius: '8px',
            padding: '3px 8px',
            fontSize: '0.7rem',
            color: '#fff',
            pointerEvents: 'none',
            zIndex: 10
          }}
        >
          <strong>{activeBar.fullLabel}:</strong> ₹{activeBar.value.toLocaleString('en-IN')} ({activeBar.count})
        </div>
      )}
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: '125px', overflow: 'visible' }}>
        <line x1={padX} y1={padTop + innerH} x2={w - padX} y2={padTop + innerH} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        {data.map((d, idx) => {
          const barH = d.value > 0 ? Math.max(6, (d.value / maxVal) * (innerH * 0.9)) : 4;
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = padTop + innerH - barH;
          const isPeak = idx === peakIdx && d.value > 0;
          const isHovered = hoverIdx === idx;
          const fill = isHovered ? '#ffffff' : isPeak ? highlightColor : d.value > 0 ? color : 'rgba(148, 163, 184, 0.2)';

          return (
            <g
              key={idx}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              <rect x={x} y={y} width={barW} height={barH} rx={4} fill={fill} opacity={isHovered ? 0.95 : 0.9} />
              <text
                x={x + barW / 2}
                y={h - 4}
                textAnchor="middle"
                fill={isHovered ? '#fff' : '#64748b'}
                fontSize="9"
                fontWeight={isHovered ? '700' : '500'}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/**
 * 4. Combo Bar + Trend Line Chart (Bank Payout: Amount Bars vs Slab Charge Line)
 */
export function ComboBarLineChart({ data = [], barColor = '#0284c7', lineColor = '#f59e0b' }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 320;
  const h = 115;
  const padX = 12;
  const padTop = 18;
  const padBottom = 22;
  const innerH = h - padTop - padBottom;
  const innerW = w - padX * 2;

  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const maxSec = Math.max(1, ...data.map((d) => d.secondary));
  const slotW = innerW / Math.max(1, data.length);
  const barW = Math.min(20, Math.max(9, slotW * 0.48));

  const linePoints = data.map((d, idx) => ({
    x: padX + idx * slotW + slotW / 2,
    y: padTop + innerH - (d.secondary / maxSec) * (innerH * 0.78) - 4,
    ...d
  }));

  const linePath = buildSmoothPath(linePoints);
  const active = hoverIdx !== null ? linePoints[hoverIdx] : null;

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {active && (
        <div
          style={{
            position: 'absolute',
            top: '-4px',
            right: '4px',
            background: 'rgba(15, 23, 42, 0.95)',
            border: `1px solid ${lineColor}`,
            borderRadius: '8px',
            padding: '3px 8px',
            fontSize: '0.7rem',
            color: '#fff',
            pointerEvents: 'none',
            zIndex: 10
          }}
        >
          <strong>{active.fullLabel}:</strong> ₹{active.value.toLocaleString('en-IN')} • Fee ₹{active.secondary.toFixed(0)}
        </div>
      )}
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: '125px', overflow: 'visible' }}>
        <line x1={padX} y1={padTop + innerH} x2={w - padX} y2={padTop + innerH} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />

        {data.map((d, idx) => {
          const barH = d.value > 0 ? Math.max(6, (d.value / maxVal) * (innerH * 0.88)) : 3;
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = padTop + innerH - barH;
          const isHovered = hoverIdx === idx;
          return (
            <rect
              key={`bar-${idx}`}
              x={x}
              y={y}
              width={barW}
              height={barH}
              rx={4}
              fill={isHovered ? '#38bdf8' : d.value > 0 ? barColor : 'rgba(148, 163, 184, 0.2)'}
              opacity={0.75}
            />
          );
        })}

        {linePath && <path d={linePath} fill="none" stroke={lineColor} strokeWidth="2.3" strokeLinecap="round" />}

        {linePoints.map((pt, idx) => (
          <g
            key={`pt-${idx}`}
            onMouseEnter={() => setHoverIdx(idx)}
            onMouseLeave={() => setHoverIdx(null)}
            style={{ cursor: 'pointer' }}
          >
            <rect x={padX + idx * slotW} y={0} width={slotW} height={h} fill="transparent" />
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === idx ? 4.5 : 2.8}
              fill={hoverIdx === idx ? '#fff' : lineColor}
              stroke={lineColor}
              strokeWidth="1.5"
            />
            <text
              x={pt.x}
              y={h - 4}
              textAnchor="middle"
              fill={hoverIdx === idx ? '#fff' : '#64748b'}
              fontSize="9"
              fontWeight={hoverIdx === idx ? '700' : '500'}
            >
              {pt.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * 5. Circular Donut Gauge Chart (Bank Verify Penny Drop)
 */
export function DonutGaugeChart({ successCount = 0, failedCount = 0, totalFee = 0 }) {
  const total = successCount + failedCount;
  const successPct = total > 0 ? Math.round((successCount / total) * 100) : 0;
  const failedPct = total > 0 ? 100 - successPct : 0;

  const size = 104;
  const strokeW = 12;
  const r = (size - strokeW) / 2;
  const circ = 2 * Math.PI * r;
  const successLen = (successPct / 100) * circ;
  const failedLen = (failedPct / 100) * circ;

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', padding: '0.35rem 0' }}>
      <div style={{ position: 'relative', width: `${size}px`, height: `${size}px`, flexShrink: 0 }}>
        <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgba(148, 163, 184, 0.15)"
            strokeWidth={strokeW}
          />
          {total > 0 && failedLen > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#f43f5e"
              strokeWidth={strokeW}
              strokeDasharray={`${failedLen} ${circ}`}
              strokeDashoffset={-successLen}
              strokeLinecap="round"
            />
          )}
          {total > 0 && successLen > 0 && (
            <circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke="#a855f7"
              strokeWidth={strokeW}
              strokeDasharray={`${successLen} ${circ}`}
              strokeLinecap="round"
            />
          )}
        </svg>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center'
          }}
        >
          <strong style={{ fontSize: '1.15rem', fontWeight: 900, color: '#fff', fontFamily: 'var(--font-mono)' }}>
            {successPct}%
          </strong>
          <span style={{ fontSize: '0.62rem', color: 'var(--text-muted)' }}>Success</span>
        </div>
      </div>

      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.45rem', fontSize: '0.76rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-muted)' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#a855f7' }} />
            Verified
          </span>
          <strong style={{ color: '#c084fc', fontFamily: 'var(--font-mono)' }}>{successCount} ({successPct}%)</strong>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-muted)' }}>
            <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f43f5e' }} />
            Failed (₹0)
          </span>
          <strong style={{ color: '#fb7185', fontFamily: 'var(--font-mono)' }}>{failedCount} ({failedPct}%)</strong>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: '0.35rem' }}>
          <span style={{ color: 'var(--text-muted)' }}>Total Fee</span>
          <strong style={{ color: 'var(--accent-amber)', fontFamily: 'var(--font-mono)' }}>₹{totalFee.toFixed(2)}</strong>
        </div>
      </div>
    </div>
  );
}

/**
 * 6. Half-Donut Arc Gauge + Mini Trend Sparkline (Offline Bill Payment)
 */
export function HalfDonutSparklineChart({
  data = [],
  submittedCount = 0,
  approvedCount = 0,
  pendingCount = 0,
  rejectedCount = 0
}) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const total = Math.max(1, submittedCount || approvedCount + pendingCount + rejectedCount);
  const approvalRate = submittedCount > 0 ? Math.round((approvedCount / submittedCount) * 100) : 0;

  // 180-degree semi-circle arc math
  const r = 42;
  const strokeW = 10;
  const cx = 56;
  const cy = 54;
  const semiCircumference = Math.PI * r;
  const approvedArc = (approvedCount / total) * semiCircumference;
  const pendingArc = (pendingCount / total) * semiCircumference;
  const rejectedArc = (rejectedCount / total) * semiCircumference;

  // Mini sparkline geometry
  const sw = 280;
  const sh = 42;
  const padX = 8;
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const sparkPoints = data.map((d, i) => ({
    x: padX + (data.length > 1 ? (i / (data.length - 1)) * (sw - padX * 2) : (sw - padX * 2) / 2),
    y: 8 + (sh - 16) - (d.value / maxVal) * (sh - 18),
    ...d
  }));
  const sparkPath = buildSmoothPath(sparkPoints);
  const sparkArea = sparkPoints.length
    ? `${sparkPath} L ${sparkPoints[sparkPoints.length - 1].x} ${sh - 4} L ${sparkPoints[0].x} ${sh - 4} Z`
    : '';
  const activePt = hoverIdx !== null ? sparkPoints[hoverIdx] : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', position: 'relative' }}>
      {/* Top Row: 180° Arc Meter + Status Legend */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
        <div style={{ position: 'relative', width: '112px', height: '66px', flexShrink: 0 }}>
          <svg viewBox="0 0 112 64" style={{ width: '112px', height: '64px', overflow: 'visible' }}>
            {/* Track Arc */}
            <path
              d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
              fill="none"
              stroke="rgba(148, 163, 184, 0.16)"
              strokeWidth={strokeW}
              strokeLinecap="round"
            />
            {/* Approved Arc (Emerald) */}
            {submittedCount > 0 && approvedArc > 0 && (
              <path
                d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                fill="none"
                stroke="#10b981"
                strokeWidth={strokeW}
                strokeDasharray={`${approvedArc} ${semiCircumference}`}
                strokeLinecap="round"
              />
            )}
            {/* Pending Arc (Sky Blue) */}
            {submittedCount > 0 && pendingArc > 0 && (
              <path
                d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                fill="none"
                stroke="#38bdf8"
                strokeWidth={strokeW}
                strokeDasharray={`${pendingArc} ${semiCircumference}`}
                strokeDashoffset={-approvedArc}
                strokeLinecap="round"
              />
            )}
            {/* Rejected Arc (Rose) */}
            {submittedCount > 0 && rejectedArc > 0 && (
              <path
                d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
                fill="none"
                stroke="#f43f5e"
                strokeWidth={strokeW}
                strokeDasharray={`${rejectedArc} ${semiCircumference}`}
                strokeDashoffset={-(approvedArc + pendingArc)}
                strokeLinecap="round"
              />
            )}
          </svg>
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: '4px',
              textAlign: 'center',
              lineHeight: 1.1
            }}
          >
            <div style={{ fontSize: '1rem', fontWeight: 900, color: '#fff', fontFamily: 'var(--font-mono)' }}>
              {approvalRate}%
            </div>
            <div style={{ fontSize: '0.58rem', color: 'var(--text-muted)', fontWeight: 700 }}>Approved</div>
          </div>
        </div>

        {/* Status Counts */}
        <div style={{ flex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.32rem 0.65rem', fontSize: '0.72rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ color: 'var(--text-muted)' }}>Total</span>
            <strong style={{ color: '#fbbf24', fontFamily: 'var(--font-mono)' }}>{submittedCount}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#10b981' }} /> Ok
            </span>
            <strong style={{ color: '#34d399', fontFamily: 'var(--font-mono)' }}>{approvedCount}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#38bdf8' }} /> Wait
            </span>
            <strong style={{ color: '#38bdf8', fontFamily: 'var(--font-mono)' }}>{pendingCount}</strong>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--text-muted)' }}>
              <span style={{ width: '6px', height: '6px', borderRadius: '50%', background: '#f43f5e' }} /> Rej
            </span>
            <strong style={{ color: '#fb7185', fontFamily: 'var(--font-mono)' }}>{rejectedCount}</strong>
          </div>
        </div>
      </div>

      {/* Bottom Mini Amber Trend Sparkline */}
      <div style={{ position: 'relative', borderTop: '1px dashed rgba(245, 158, 11, 0.22)', paddingTop: '0.3rem' }}>
        {activePt && (
          <div
            style={{
              position: 'absolute',
              top: '-18px',
              right: '2px',
              background: 'rgba(15, 23, 42, 0.95)',
              border: '1px solid #f59e0b',
              borderRadius: '6px',
              padding: '2px 7px',
              fontSize: '0.66rem',
              color: '#fff',
              pointerEvents: 'none',
              zIndex: 10
            }}
          >
            <strong>{activePt.fullLabel}:</strong> ₹{activePt.value.toLocaleString('en-IN')} ({activePt.count})
          </div>
        )}
        <svg viewBox={`0 0 ${sw} ${sh}`} style={{ width: '100%', height: '42px', overflow: 'visible' }}>
          <defs>
            <linearGradient id="offlineSparkGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#f59e0b" stopOpacity="0.02" />
            </linearGradient>
          </defs>
          {sparkArea && <path d={sparkArea} fill="url(#offlineSparkGrad)" />}
          {sparkPath && <path d={sparkPath} fill="none" stroke="#f59e0b" strokeWidth="2" strokeLinecap="round" />}
          {sparkPoints.map((pt, idx) => (
            <g
              key={idx}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              <circle cx={pt.x} cy={pt.y} r={8} fill="transparent" />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={hoverIdx === idx ? 4 : pt.value > 0 ? 2.6 : 1.8}
                fill={hoverIdx === idx ? '#fff' : '#fbbf24'}
                stroke="#f59e0b"
                strokeWidth="1.5"
              />
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

const SERVICE_SHORT_LABELS = {
  QR: 'QR',
  'Offline Bill': 'Offline',
  'Live Bill': 'Live',
  Payout: 'Payout',
  'Penny Drop': 'Penny',
  'CC Bill Pay': 'CC Bill'
};

/**
 * 7. 6-Color Vertical Bar Chart (Total Charges across 6 Services)
 */
export function ServiceChargeBarChart({ segments = [], total = 0 }) {
  const [hoverIdx, setHoverIdx] = useState(null);
  const w = 320;
  const h = 115;
  const padX = 10;
  const padTop = 18;
  const padBottom = 22;
  const innerH = h - padTop - padBottom;
  const innerW = w - padX * 2;

  const normalized = (segments || []).map((seg) => ({
    ...seg,
    val: Number(seg.val || 0),
    shortLabel: SERVICE_SHORT_LABELS[seg.label] || seg.label
  }));

  const maxVal = Math.max(1, ...normalized.map((s) => s.val));
  const slotW = innerW / Math.max(1, normalized.length);
  const barW = Math.min(26, Math.max(12, slotW * 0.52));

  const active = hoverIdx !== null ? normalized[hoverIdx] : null;
  const activePct = active && total > 0 ? ((active.val / total) * 100).toFixed(1) : '0.0';

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {active && (
        <div
          style={{
            position: 'absolute',
            top: '-4px',
            right: '4px',
            background: 'rgba(15, 23, 42, 0.95)',
            border: `1px solid ${active.color}`,
            borderRadius: '8px',
            padding: '3px 8px',
            fontSize: '0.7rem',
            color: '#fff',
            pointerEvents: 'none',
            zIndex: 10
          }}
        >
          <strong>{active.label}:</strong> ₹{active.val.toLocaleString('en-IN', { minimumFractionDigits: 2 })} ({activePct}%)
        </div>
      )}
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: '125px', overflow: 'visible' }}>
        <line x1={padX} y1={padTop + innerH} x2={w - padX} y2={padTop + innerH} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        {normalized.map((seg, idx) => {
          const barH = seg.val > 0 ? Math.max(8, (seg.val / maxVal) * (innerH * 0.88)) : 4;
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = padTop + innerH - barH;
          const isHovered = hoverIdx === idx;
          const compactVal = seg.val >= 1000 ? `₹${(seg.val / 1000).toFixed(1)}k` : `₹${Math.round(seg.val)}`;

          return (
            <g
              key={seg.label}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
              style={{ cursor: 'pointer' }}
            >
              <rect x={padX + idx * slotW} y={0} width={slotW} height={h} fill="transparent" />
              {seg.val > 0 && (
                <text
                  x={x + barW / 2}
                  y={Math.max(10, y - 5)}
                  textAnchor="middle"
                  fill={isHovered ? '#fff' : '#cbd5e1'}
                  fontSize="8.5"
                  fontWeight="700"
                >
                  {compactVal}
                </text>
              )}
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                rx={5}
                fill={seg.val > 0 ? seg.color : `${seg.color}44`}
                opacity={isHovered ? 1 : seg.val > 0 ? 0.88 : 0.55}
              />
              <text
                x={x + barW / 2}
                y={h - 4}
                textAnchor="middle"
                fill={isHovered ? '#fff' : '#94a3b8'}
                fontSize="8.5"
                fontWeight={isHovered ? '700' : '600'}
              >
                {seg.shortLabel}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
