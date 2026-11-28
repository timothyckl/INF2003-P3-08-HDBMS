import * as React from "react"
import { createPortal } from "react-dom"
import { CheckIcon, ChevronDownIcon } from "lucide-react"
import { cn } from "@/lib/utils"

const GAP = 4
const MAX_HEIGHT = 320
const CLOSE_MS = 300
const OPEN_KEYS = new Set([" ", "Enter", "F4"])

function readOptions(select) {
  return [...select.options].map((option, index) => ({
    index,
    value: option.value,
    label: option.textContent,
    disabled: option.disabled || option.parentElement?.disabled === true,
    group: option.parentElement?.tagName === "OPTGROUP" ? option.parentElement.label : null,
  }))
}

// Sets the select's value the way a person would, so React's onChange and
// any form listening for changes both run.
function choose(select, value) {
  if (select.value === value) return
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set
  setter.call(select, value)
  select.dispatchEvent(new Event("input", { bubbles: true }))
  select.dispatchEvent(new Event("change", { bubbles: true }))
}

function place(select) {
  const rect = select.getBoundingClientRect()
  const below = window.innerHeight - rect.bottom - GAP * 2
  const above = rect.top - GAP * 2
  const up = below < 160 && above > below
  return {
    left: rect.left,
    minWidth: rect.width,
    maxWidth: Math.max(rect.width, window.innerWidth - rect.left - GAP * 2),
    maxHeight: Math.max(96, Math.min(MAX_HEIGHT, up ? above : below)),
    ...(up ? { bottom: window.innerHeight - rect.top + GAP } : { top: rect.bottom + GAP }),
    up,
  }
}

function nextEnabled(options, from, step) {
  for (let index = from + step; index >= 0 && index < options.length; index += step) {
    if (!options[index].disabled) return index
  }
  return from
}

// A real <select> stays the control (labels, forms, screen readers and tests
// use it), but its list is drawn by the page so it looks and animates the same
// in every browser: it grows open and fades like More filters. A tap on a
// touch screen opens the same list; the phone's own picker is held back, since
// some browsers (such as Firefox) do not open it reliably.
function NativeSelect({
  className,
  wrapperClassName,
  size = "default",
  ref,
  onKeyDown,
  onMouseDown,
  onTouchStart,
  onTouchEnd,
  ...props
}) {
  const selectRef = React.useRef(null)
  const listRef = React.useRef(null)
  const touchStart = React.useRef(null)
  const typed = React.useRef({ text: "", at: 0 })
  const closeTimer = React.useRef(null)
  const listId = React.useId()
  const [menu, setMenu] = React.useState(null)
  // open: the list is showing; shown: its opening animation has started.
  const [open, setOpen] = React.useState(false)
  const [shown, setShown] = React.useState(false)
  const [active, setActive] = React.useState(-1)
  // Pressed, for the press glow: Firefox gives no :active once mouse-down is handled.
  const [pressed, setPressed] = React.useState(false)

  const setRefs = (node) => {
    selectRef.current = node
    if (typeof ref === "function") ref(node)
    else if (ref) ref.current = node
  }

  const close = React.useCallback(() => {
    setOpen(false)
    setShown(false)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(() => setMenu(null), CLOSE_MS)
  }, [])

  const show = () => {
    const select = selectRef.current
    if (!select || select.disabled) return
    window.clearTimeout(closeTimer.current)
    const options = readOptions(select)
    setMenu({ options, position: place(select) })
    setActive(select.selectedIndex)
    setOpen(true)
    // Draw it closed first so the opening is animated.
    requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
  }

  const pick = (index) => {
    const option = menu?.options[index]
    if (!option || option.disabled) return
    choose(selectRef.current, option.value)
    close()
    selectRef.current.focus()
  }

  // Close on a click elsewhere, on scrolling the page or on resizing.
  React.useEffect(() => {
    if (!open) return undefined
    const outside = (event) => {
      if (!listRef.current?.contains(event.target) && event.target !== selectRef.current) close()
    }
    const scroll = (event) => { if (!listRef.current?.contains(event.target)) close() }
    document.addEventListener("pointerdown", outside, true)
    window.addEventListener("scroll", scroll, true)
    window.addEventListener("resize", close)
    return () => {
      document.removeEventListener("pointerdown", outside, true)
      window.removeEventListener("scroll", scroll, true)
      window.removeEventListener("resize", close)
    }
  }, [open, close])

  React.useEffect(() => {
    if (!open || active < 0) return
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: "nearest" })
  }, [open, active])

  React.useEffect(() => () => window.clearTimeout(closeTimer.current), [])

  const keyDown = (event) => {
    onKeyDown?.(event)
    if (event.defaultPrevented) return
    if (!open) {
      if (OPEN_KEYS.has(event.key) || (event.altKey && event.key === "ArrowDown")) {
        event.preventDefault()
        show()
      }
      return
    }
    const options = menu.options
    if (event.key === "Escape" || event.key === "Tab") {
      if (event.key === "Escape") event.preventDefault()
      close()
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      setActive((index) => nextEnabled(options, index, event.key === "ArrowDown" ? 1 : -1))
    } else if (event.key === "Home" || event.key === "End") {
      event.preventDefault()
      setActive(event.key === "Home" ? nextEnabled(options, -1, 1) : nextEnabled(options, options.length, -1))
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault()
      pick(active)
    } else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      // Typing jumps to the first option that starts with the typed letters.
      event.preventDefault()
      const now = Date.now()
      const text = (now - typed.current.at < 700 ? typed.current.text : "") + event.key.toLowerCase()
      typed.current = { text, at: now }
      const match = options.find((option) => !option.disabled && option.label.trim().toLowerCase().startsWith(text))
      if (match) setActive(match.index)
    }
  }

  const mouseDown = (event) => {
    onMouseDown?.(event)
    if (event.defaultPrevented || event.button !== 0) return
    event.preventDefault()
    setPressed(true)
    window.addEventListener("mouseup", () => setPressed(false), { once: true })
    selectRef.current.focus()
    if (open) close()
    else show()
  }

  // A tap (not a scroll) opens the list. Cancelling the touch's end stops the
  // phone's picker and the mouse events that would otherwise follow it.
  const touchStarted = (event) => {
    onTouchStart?.(event)
    const touch = event.touches[0]
    touchStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null
  }
  const touchEnded = (event) => {
    onTouchEnd?.(event)
    const start = touchStart.current
    const touch = event.changedTouches[0]
    touchStart.current = null
    if (event.defaultPrevented || !start || !touch || Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 10) return
    event.preventDefault()
    selectRef.current.focus()
    if (open) close()
    else show()
  }

  return (
    <div
      className={cn("group/native-select relative w-fit has-[select:disabled]:opacity-50", wrapperClassName)}
      data-slot="native-select-wrapper"
    >
      <select
        ref={setRefs}
        data-slot="native-select"
        data-size={size}
        data-pressed={pressed || undefined}
        aria-expanded={open}
        aria-controls={menu ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        className={cn(
          "peer h-9 w-full min-w-0 appearance-none rounded-md border border-input bg-transparent px-3 py-2 pr-9 text-sm shadow-xs transition-[color,background-color,border-color,box-shadow] outline-none selection:bg-primary selection:text-primary-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed data-[size=sm]:h-8 data-[size=sm]:py-1 dark:bg-input/30 dark:hover:bg-input/50",
          "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
          className
        )}
        onMouseDown={mouseDown}
        onTouchStart={touchStarted}
        onTouchEnd={touchEnded}
        onKeyDown={keyDown}
        {...props}
      />
      <ChevronDownIcon
        className={cn("pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground opacity-50 transition-transform duration-200 select-none motion-reduce:transition-none",
          open && "rotate-180")}
        aria-hidden="true"
        data-slot="native-select-icon"
      />
      {menu && createPortal(
        <div
          className={cn("fixed z-50 grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none",
            open && shown ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")}
          style={{ left: menu.position.left, top: menu.position.top, bottom: menu.position.bottom,
            minWidth: menu.position.minWidth, maxWidth: menu.position.maxWidth }}
        >
          <div className="min-h-0 overflow-clip [overflow-clip-margin:1.5rem]">
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label={props["aria-label"]}
              className="overflow-y-auto overscroll-contain rounded-md border border-input bg-popover/95 p-1 text-sm text-popover-foreground shadow-lg backdrop-blur-md"
              style={{ maxHeight: menu.position.maxHeight }}
              onMouseDown={(event) => event.preventDefault()}
            >
              {menu.options.map((option, index) => {
                const chosen = index === selectRef.current?.selectedIndex
                return <React.Fragment key={index}>
                  {option.group && option.group !== menu.options[index - 1]?.group &&
                    <li role="presentation" className="px-2 pt-2 pb-1 text-xs text-muted-foreground">{option.group}</li>}
                  <li
                    id={`${listId}-${index}`}
                    data-index={index}
                    role="option"
                    aria-selected={chosen}
                    aria-disabled={option.disabled || undefined}
                    className={cn("flex cursor-default items-center justify-between gap-3 rounded-sm px-2 py-1.5 whitespace-nowrap select-none",
                      index === active && !option.disabled && "bg-accent text-accent-foreground",
                      chosen && "font-medium", option.disabled && "opacity-50")}
                    onMouseMove={() => { if (!option.disabled && index !== active) setActive(index) }}
                    onClick={() => pick(index)}
                  >
                    {option.label}
                    {chosen && <CheckIcon className="size-4 shrink-0" aria-hidden="true" />}
                  </li>
                </React.Fragment>
              })}
            </ul>
          </div>
        </div>,
        document.body
      )}
    </div>
  )
}

function NativeSelectOption({
  className,
  ...props
}) {
  return (
    <option
      data-slot="native-select-option"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  )
}

function NativeSelectOptGroup({
  className,
  ...props
}) {
  return (
    <optgroup
      data-slot="native-select-optgroup"
      className={cn("bg-[Canvas] text-[CanvasText]", className)}
      {...props}
    />
  )
}

export { NativeSelect, NativeSelectOptGroup, NativeSelectOption }
