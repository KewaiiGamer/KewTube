import type { ActivityMetricPoint } from "@/lib/types";

type MetricKey = "likes" | "comments" | "subscribers";

export function ActivityChart({ title, data, dataKey }: {
  title: string;
  data: ActivityMetricPoint[];
  dataKey: MetricKey;
}) {
  const values = data.map((point) => point[dataKey]);
  const maximum = Math.max(1, ...values);
  const points = values.map((value, index) => ({
    x: values.length === 1 ? 300 : 20 + (index / (values.length - 1)) * 560,
    y: 140 - (value / maximum) * 120,
    value,
    label: data[index].label,
  }));
  const total = values.reduce((sum, value) => sum + value, 0);

  return (
    <section className="activity-chart">
      <h3>{title}</h3>
      {points.length === 0 ? <p className="activity-chart__empty">No activity in this period.</p> : (
        <>
          <svg viewBox="0 0 600 160" role="img" aria-label={`${title} over the selected period`}>
            <line x1="20" y1="140" x2="580" y2="140" stroke="var(--border)" />
            <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} />
            {points.map((point) => (
              <circle key={point.label} cx={point.x} cy={point.y} r="4">
                <title>{`${point.label}: ${point.value}`}</title>
              </circle>
            ))}
          </svg>
          <p className="activity-chart__total">Total: {total}</p>
        </>
      )}
    </section>
  );
}
