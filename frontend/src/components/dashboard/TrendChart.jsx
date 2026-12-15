import React from "react";

export default function TrendChart({ title, subtitle, labels = [], series = [], emptyMessage = "No historical activity available yet." }) {
  const pointsCount = Math.max(labels.length, 1);
  const maxValue = Math.max(1, ...series.flatMap((item) => item.values || []));
  const x = (index) => 24 + (index * 552) / Math.max(pointsCount - 1, 1);
  const y = (value) => 158 - ((value || 0) / maxValue) * 128;
  const hasData = series.some((item) => (item.values || []).some((value) => value > 0));

  return (
    <section className="dashboard-panel dashboard-chart-panel">
      <div className="dashboard-panel-heading">
        <div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>
      </div>
      {hasData ? (
        <>
          <div className="dashboard-chart-wrap">
            <svg viewBox="0 0 600 180" role="img" aria-label={`${title} trend chart`} preserveAspectRatio="none">
              {[0, 1, 2, 3].map((line) => {
                const yy = 30 + line * 42;
                return <line key={line} x1="24" x2="576" y1={yy} y2={yy} className="dashboard-chart-gridline" />;
              })}
              {series.map((item, seriesIndex) => {
                const values = item.values || [];
                const coordinates = values.map((value, index) => `${x(index)},${y(value)}`).join(" ");
                return (
                  <g key={item.name}>
                    {values.length > 1 && <polyline points={coordinates} fill="none" stroke={item.color} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />}
                    {values.map((value, index) => (
                      <circle key={`${seriesIndex}-${index}`} cx={x(index)} cy={y(value)} r="3.5" fill={item.color}>
                        <title>{`${labels[index]}: ${item.name} ${value}`}</title>
                      </circle>
                    ))}
                  </g>
                );
              })}
            </svg>
          </div>
          <div className="dashboard-chart-labels" aria-hidden="true">
            {labels.map((label, index) => <span key={`${label}-${index}`}>{label}</span>)}
          </div>
          <div className="dashboard-chart-legend">
            {series.map((item) => <span key={item.name}><i style={{ background: item.color }} />{item.name}</span>)}
          </div>
        </>
      ) : <div className="dashboard-chart-empty">{emptyMessage}</div>}
    </section>
  );
}
