import { Building2, School, TrainFront, Utensils } from "lucide-react";

// The Explore map's height; its loading states use it too, so nothing jumps when it loads.
export const MAP_HEIGHT = "h-[28rem] lg:h-[36rem]";

export const MARKERS = {
  hdb_blocks: { color: "#2563eb", Icon: Building2 },
  schools: { color: "#d97706", Icon: School },
  mrt_exits: { color: "#7c3aed", Icon: TrainFront },
  hawker_centres: { color: "#e11d48", Icon: Utensils },
};
