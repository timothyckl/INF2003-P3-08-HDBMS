import { useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// Hover backgrounds would cover the pill, so the pressed choice drops them.
export const ON_PILL = "hover:bg-transparent dark:hover:bg-transparent";

function chosenIn(group) {
  const mark = group.querySelector('[aria-pressed="true"], input:checked');
  return mark?.matches("input") ? mark.closest("label") : mark;
}

// A segmented control whose highlight slides to the pressed button or checked radio.
export function SlidingGroup({ as: Group = "div", value, className, pillClassName, children, ref, ...props }) {
  const groupRef = useRef(null);
  const setRefs = (node) => {
    groupRef.current = node;
    if (typeof ref === "function") ref(node);
    else if (ref) ref.current = node;
  };
  const [pill, setPill] = useState(null);
  useLayoutEffect(() => {
    const group = groupRef.current;
    const place = () => {
      const chosen = chosenIn(group);
      setPill((old) => chosen && {
        x: chosen.offsetLeft, y: chosen.offsetTop, width: chosen.offsetWidth, height: chosen.offsetHeight,
        slide: Boolean(old),
      });
    };
    place();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(place);
    observer.observe(group);
    for (const child of group.children) observer.observe(child);
    return () => observer.disconnect();
  }, [value]);
  return (
    <Group ref={setRefs} className={cn("relative isolate", className)} {...props}>
      {children}
      {pill && <span aria-hidden="true" className={cn("absolute top-0 left-0 -z-10 rounded-md", pillClassName,
        pill.slide && "transition-[transform,width,height] duration-250 ease-out motion-reduce:transition-none")}
        style={{ transform: `translate(${pill.x}px, ${pill.y}px)`, width: pill.width, height: pill.height }} />}
    </Group>
  );
}
