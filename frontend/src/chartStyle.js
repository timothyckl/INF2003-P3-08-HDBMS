// Shared Recharts styling, so charts follow the light and dark theme colours.
export const AXIS = { fontSize: 12, fill: "var(--muted-foreground)" };

export const TOOLTIP = {
  contentStyle: {
    background: "var(--popover)", border: "1px solid var(--border)", borderRadius: 8,
    color: "var(--popover-foreground)", fontSize: 12,
  },
  labelStyle: { color: "var(--popover-foreground)", fontWeight: 500 },
};
