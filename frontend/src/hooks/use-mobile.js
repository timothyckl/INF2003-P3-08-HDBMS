import * as React from "react"

const MOBILE_BREAKPOINT = 768

export function useIsMobile() {
  const [isMobile, setIsMobile] = React.useState(undefined)

  React.useEffect(() => {
    // Same rule as the CSS breakpoint, which a page wider than the screen
    // cannot skew the way it skews window.innerWidth on phones.
    // Test browsers may not provide matchMedia; the width check still works.
    const mql = window.matchMedia?.(`(max-width: ${MOBILE_BREAKPOINT - 1}px)`)
    const onChange = () => {
      setIsMobile(mql && typeof mql.matches === "boolean" ? mql.matches : window.innerWidth < MOBILE_BREAKPOINT)
    }
    mql?.addEventListener?.("change", onChange)
    onChange()
    return () => mql?.removeEventListener?.("change", onChange)
  }, [])

  return !!isMobile
}
