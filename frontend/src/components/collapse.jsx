import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// Grows to its full height and fades in as it opens, and shrinks back as it closes.
// Closed content stays mounted but cannot be reached. The space above the
// content (spacing) collapses with it, so a closed panel takes no room.
// Floating panels keep room around them for their shadow.
export function Collapse({ id, open, spacing, className, outerClassName, floating = false, children }) {
  return <div id={id} inert={!open}
    className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
      open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0", outerClassName)}>
    <div className={cn("min-h-0 overflow-clip", floating && "[overflow-clip-margin:1.5rem]")}>
      <div className={spacing}><div className={className}>{children}</div></div>
    </div>
  </div>;
}

// A pop-up list (such as search suggestions) that follows its content's
// height: it grows open, resizes smoothly as the list changes and shrinks
// closed before it goes. While closing it keeps showing what it last showed.
export function GrowIn({ open, className, children }) {
  const inner = useRef(null);
  const last = useRef(children);
  const [mounted, setMounted] = useState(open);
  const [height, setHeight] = useState(0);
  if (open) last.current = children;

  useEffect(() => {
    if (open) {
      setMounted(true);
      return undefined;
    }
    const timer = setTimeout(() => setMounted(false), 300);
    return () => clearTimeout(timer);
  }, [open]);

  useLayoutEffect(() => {
    if (!mounted) return undefined;
    if (!open) {
      setHeight(0);
      return undefined;
    }
    const node = inner.current;
    const measure = () => setHeight(node.offsetHeight);
    let observer;
    // Wait two frames so the closed size is drawn first and the growth shows.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        measure();
        if (typeof ResizeObserver !== "undefined") {
          observer = new ResizeObserver(measure);
          observer.observe(node);
        }
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
    };
  }, [open, mounted]);

  if (!mounted && !open) return null;
  return <div inert={!open} style={{ height }}
    className={cn("overflow-clip transition-[height,opacity] duration-300 ease-out [overflow-clip-margin:1.5rem] motion-reduce:transition-none",
      open && height > 0 ? "opacity-100" : "opacity-0", className)}>
    <div ref={inner}>{open ? children : last.current}</div>
  </div>;
}
