import { flushSync } from "react-dom";

// Swaps one view for another with a sideways slide: going forward, the old view
// leaves to the left as the new one comes in from the right; going back, the
// reverse. Used by Explore (Results and Map) and Trends (Month and Town).
// The area needs the slide-view class. Browsers without view transitions, and
// viewers who prefer reduced motion, switch at once.
export function slideViews(area, forward, apply) {
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (!area || !document.startViewTransition || reduced) {
    apply();
    return;
  }
  // Only the part on screen slides. Firefox shrinks a snapshot taller than the
  // window to fit, which squashed long views.
  const fitWindow = () => {
    area.style.maxHeight = `${Math.max(0, window.innerHeight - area.getBoundingClientRect().top)}px`;
    area.style.overflow = "clip";
  };
  const root = document.documentElement;
  root.dataset.viewSlide = forward ? "forward" : "back";
  fitWindow();
  const transition = document.startViewTransition(() => { flushSync(apply); fitWindow(); });
  transition.finished.finally(() => {
    delete root.dataset.viewSlide;
    area.style.maxHeight = "";
    area.style.overflow = "";
  });
}
