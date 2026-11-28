import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";

// A row of summary cards, each with a label, a large value, an optional note
// and an optional badge beside the label.
export default function MetricStrip({ label, items }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" role="group" aria-label={label}>
      {items.map((item) => <Card key={item.label} className="gap-0 p-4">
        <dl>
          <dt className="flex flex-wrap items-start justify-between gap-2 text-xs text-muted-foreground">{item.label}
            {item.badge && <Badge variant="outline" className="text-foreground">{item.badge}</Badge>}</dt>
          <dd className="mt-2"><span className="price block text-xl sm:text-2xl">{item.value}</span>
            {item.detail && <small className="mt-1 block text-xs text-muted-foreground">{item.detail}</small>}</dd>
        </dl>
      </Card>)}
    </div>
  );
}
