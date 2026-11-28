import { createContext, useContext, useState } from "react";
import { Columns2, X } from "lucide-react";
import { Link, useLocation } from "react-router";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";

const KEY = "hdbms:comparison-ids";
const LABELS_KEY = "hdbms:comparison-labels";
const LIMIT = 4;
const SelectionContext = createContext(null);

function validId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function readStored(key, fallback) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

function readSelection() {
  const value = readStored(KEY, []);
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter(validId))].slice(0, LIMIT);
}

function readLabels() {
  const value = readStored(LABELS_KEY, {});
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

// Sales selected before labels were stored fall back to their ID.
function saleName(labels, id) {
  const label = labels[id];
  return label ? `${label.address}, ${label.month}` : `sale #${id}`;
}

function capitalised(text) {
  return text[0].toUpperCase() + text.slice(1);
}

export function SelectionProvider({ children }) {
  const [ids, setIds] = useState(readSelection);
  const [labels, setLabels] = useState(readLabels);
  const [notice, setNotice] = useState("");

  function update(next, nextLabels) {
    const kept = Object.fromEntries(next.filter((id) => nextLabels[id]).map((id) => [id, nextLabels[id]]));
    setIds(next);
    setLabels(kept);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(next));
      sessionStorage.setItem(LABELS_KEY, JSON.stringify(kept));
    } catch {
      setNotice("Selection cannot be saved for this session.");
    }
  }

  function add(id, label) {
    if (!validId(id)) return;
    const nextLabels = label ? { ...labels, [id]: label } : labels;
    const name = capitalised(saleName(nextLabels, id));
    if (ids.includes(id)) {
      setNotice(`${name} is already selected.`);
    } else if (ids.length === LIMIT) {
      setNotice("Select up to four past sales. Remove one to add another.");
    } else {
      update([...ids, id], nextLabels);
      setNotice(`${name} added to your selection.`);
    }
  }

  function remove(id) {
    const name = capitalised(saleName(labels, id));
    update(ids.filter((selected) => selected !== id), labels);
    setNotice(`${name} removed from your selection.`);
  }

  function clear() {
    update([], {});
    setNotice("Comparison selection cleared.");
  }

  // Replace the selection, for example from a shared comparison link.
  function replace(next) {
    const valid = [...new Set(next.filter(validId))].slice(0, LIMIT);
    update(valid, labels);
    setNotice(`${valid.length} of 4 past sales selected from the comparison link.`);
  }

  const full = ids.length >= LIMIT;

  return (
    <SelectionContext.Provider value={{ ids, labels, full, notice, add, remove, clear, replace }}>
      {children}
    </SelectionContext.Provider>
  );
}

export function useSelection() {
  return useContext(SelectionContext);
}

export function SelectionBar() {
  const { ids, labels, notice, remove, clear } = useSelection();
  const location = useLocation();
  // Only Explore (its list and map) shows the bar; other pages keep the
  // selection and the sidebar's Compare count without it covering the page.
  if (!ids.length || location.pathname !== "/") {
    return <span className="sr-only" role="status">{notice}</span>;
  }
  const compareLabel = <><Columns2 aria-hidden="true" />
    <span className="md:hidden">Compare</span><span className="hidden md:inline">Compare selected</span></>;
  return (
    <aside aria-label="Selected past sales"
      className="sticky bottom-0 z-20 flex w-full cursor-default items-center gap-3 border-t-[3px] border-foreground/45 bg-background/95 px-4 py-3 backdrop-blur-md md:bottom-4 md:mx-auto md:mb-4 md:w-[calc(100%-2rem)] md:max-w-4xl md:rounded-xl md:border-[3px] md:p-2 md:pl-4 md:shadow-lg">
      <p className="flex shrink-0 flex-col text-sm leading-tight">
        <span className="text-xs text-muted-foreground">Selected for comparison</span>
        <span><strong className="font-medium">{ids.length} of 4</strong> sales</span>
      </p>
      <Separator orientation="vertical" className="hidden h-8 md:block" />
      <ol className="hidden min-w-0 flex-1 flex-wrap gap-1.5 md:flex">
        {ids.map((id) => (
          <li key={id} className="flex min-w-0">
            {/* The whole chip removes the sale, not only its ×. */}
            <Button type="button" variant="secondary" size="xs" onClick={() => remove(id)}
              aria-label={`Remove ${saleName(labels, id)}`} title="Remove from comparison"
              className="h-auto min-w-0 gap-1.5 py-1 pr-1.5 pl-2.5 font-normal hover:bg-accent">
              <span className="truncate">
                {labels[id]
                  ? <><span>{labels[id].address}</span> <small className="text-muted-foreground">· {labels[id].month}</small></>
                  : <span>Sale #{id}</span>}
              </span>
              <X aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ol>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        <Button type="button" variant="ghost" className="hidden md:inline-flex" onClick={clear}>Remove all</Button>
        {/* A comparison needs two sales, so the button waits for the second. */}
        {ids.length < 2
          ? <Button type="button" disabled aria-label="Compare selected" title="Select at least two sales to compare">
            {compareLabel}</Button>
          : <Button asChild><Link to="/compare" aria-label="Compare selected">{compareLabel}</Link></Button>}
      </div>
      <span className="sr-only" role="status">{notice}</span>
    </aside>
  );
}
