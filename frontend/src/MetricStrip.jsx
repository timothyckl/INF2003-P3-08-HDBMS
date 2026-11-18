export default function MetricStrip({ label, items }) {
  return (
    <div className="metric-strip panel" role="group" aria-label={label}>
      {items.map((item) => <dl key={item.label}>
        <dt>{item.label}</dt>
        <dd>{item.value}{item.detail && <small>{item.detail}</small>}</dd>
      </dl>)}
    </div>
  );
}
