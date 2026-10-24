import { createContext, useContext, useState } from "react";
import { Link, useLocation } from "react-router";

const KEY = "hdbms:comparison-ids";
const SelectionContext = createContext(null);

function validId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function readSelection() {
  try {
    const value = JSON.parse(sessionStorage.getItem(KEY) || "[]");
    if (!Array.isArray(value)) return [];
    return [...new Set(value.filter(validId))].slice(0, 4);
  } catch {
    return [];
  }
}

export function SelectionProvider({ children }) {
  const [ids, setIds] = useState(readSelection);
  const [notice, setNotice] = useState("");

  function update(next) {
    setIds(next);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      setNotice("Selection cannot be saved for this session.");
    }
  }

  function add(id) {
    if (!validId(id)) return;
    if (ids.includes(id)) {
      setNotice(`Sale #${id} is already selected.`);
    } else if (ids.length === 4) {
      setNotice("Select up to four past sales. Remove one to add another.");
    } else {
      update([...ids, id]);
      setNotice(`Sale #${id} added to your selection.`);
    }
  }

  function remove(id) {
    update(ids.filter((selected) => selected !== id));
    setNotice(`Sale #${id} removed from your selection.`);
  }

  function clear() {
    update([]);
    setNotice("Comparison selection cleared.");
  }

  return (
    <SelectionContext.Provider value={{ ids, notice, add, remove, clear }}>
      {children}
    </SelectionContext.Provider>
  );
}

export function useSelection() {
  return useContext(SelectionContext);
}

export function SelectionBar() {
  const { ids, notice, remove } = useSelection();
  const location = useLocation();
  if (!ids.length || location.pathname === "/compare") {
    return <span className="visually-hidden" role="status">{notice}</span>;
  }
  return (
    <aside className="selection-bar" aria-label="Selected past sales">
      <div className="selection-inner">
        <strong>Selected for comparison: {ids.length} of 4</strong>
        <ol>
          {ids.map((id) => (
            <li key={id}>
              <span>Sale #{id}</span>
              <button type="button" onClick={() => remove(id)} aria-label={`Remove sale #${id}`}>
                Remove
              </button>
            </li>
          ))}
        </ol>
        <Link className="selection-compare" to="/compare">Compare selected</Link>
        <span className="visually-hidden" role="status">{notice}</span>
      </div>
    </aside>
  );
}
