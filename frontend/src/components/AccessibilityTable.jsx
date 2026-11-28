import { formatRadius } from "../format";

const COLUMNS = [
  ["mrt_stations", "MRT stations"],
  ["hawker_centres", "Hawker centres"],
];

export default function AccessibilityTable({ data }) {
  if (!data) return null;
  const thresholds = data.thresholds_m;
  return <section className="border-t pt-4" aria-label="Amenity accessibility">
    <p className="text-sm font-medium">Amenity accessibility</p>
    <p className="mt-1 text-xs text-muted-foreground">
      Fixed straight-line distances. Counts are cumulative and do not change with the nearby radius.
      MRT stations count once per station; schools are shown separately.
    </p>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead><tr className="border-b text-muted-foreground">
          <th scope="col" className="pb-2 font-medium">Within</th>
          {COLUMNS.map(([key, label]) => <th scope="col" key={key} className="pb-2 text-right font-medium">{label}</th>)}
        </tr></thead>
        <tbody>{thresholds.map((limit, index) => <tr key={limit} className="border-b last:border-0">
          <th scope="row" className="py-2 font-medium">{formatRadius(limit)}</th>
          {COLUMNS.map(([key]) => <td key={key} className="py-2 text-right tabular-nums">
            {data[key]?.status === "complete" ? data[key].cumulative[index] : <span className="text-muted-foreground">Unavailable</span>}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
