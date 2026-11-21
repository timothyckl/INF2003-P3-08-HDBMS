import { createContext, useContext, useState } from "react";
import { RiAddLine, RiArrowRightLine, RiCloseLine } from "react-icons/ri";
import { Link, useLocation } from "react-router";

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
  // selection and the header's Compare count without it covering the page.
  if (!ids.length || location.pathname !== "/") {
    return <span className="visually-hidden" role="status">{notice}</span>;
  }
  return (
    <aside className="selection-bar" aria-label="Selected past sales">
      <div className="selection-inner">
        <p className="selection-count"><span>Selected for comparison</span><strong>{ids.length} of 4</strong></p>
        <ol>
          {ids.map((id) => (
            <li key={id}>
              {labels[id]
                ? <span className="selection-label">
                  {labels[id].address} <small>{labels[id].month} · Sale #{id}</small>
                </span>
                : <span className="selection-label">Sale #{id}</span>}
              <button type="button" onClick={() => remove(id)} aria-label={`Remove ${saleName(labels, id)}`}>
                <RiCloseLine aria-hidden="true" />
              </button>
            </li>
          ))}
          {Array.from({ length: LIMIT - ids.length }, (_, index) => (
            <li className="selection-empty" key={`empty-${index}`} aria-hidden="true">
              <RiAddLine />Add a sale
            </li>
          ))}
        </ol>
        <div className="selection-actions">
          <button className="selection-clear" type="button" onClick={clear}>Remove all</button>
          <Link className="selection-compare" to="/compare">Compare selected<RiArrowRightLine aria-hidden="true" /></Link>
        </div>
        <span className="visually-hidden" role="status">{notice}</span>
      </div>
    </aside>
  );
}
