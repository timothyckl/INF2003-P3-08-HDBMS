export default function MetricStrip({ label, items }) {
  return (
    <dl className="metric-strip panel" role="group" aria-label={label}>
      {items.map((item) => <div key={item.label}>
        <dt>{item.label}</dt>
        <dd>{item.value}</dd>
        {item.detail && <small>{item.detail}</small>}
      </div>)}
    </dl>
  );
}
