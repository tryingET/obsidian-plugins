export const SIDEPANEL_STYLESHEET_ATTR = "data-lmx-sidepanel-styles"

const SIDEPANEL_STYLESHEET_CSS = `
#lmx-sidepanel-content-root {
  color: var(--text-normal, inherit);
  font-family: var(--font-interface, inherit);
  font-size: var(--font-ui-small, 12px);
  line-height: 1.35;
  box-sizing: border-box;
}

#lmx-sidepanel-content-root *,
#lmx-sidepanel-content-root *::before,
#lmx-sidepanel-content-root *::after {
  box-sizing: border-box;
}

#lmx-sidepanel-content-root .lmx-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 6px;
}

#lmx-sidepanel-content-root .lmx-title {
  font-weight: 600;
  font-size: 12px;
  letter-spacing: 0.01em;
  color: var(--text-normal, inherit);
}

#lmx-sidepanel-content-root .lmx-filter-controls {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 6px;
}

#lmx-sidepanel-content-root .lmx-filter-input {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  padding: 4px 8px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.24));
  background: var(--background-primary, transparent);
  color: var(--text-normal, inherit);
  transition: border-color 90ms ease, box-shadow 90ms ease;
}

#lmx-sidepanel-content-root .lmx-filter-input:focus {
  outline: none;
  border-color: var(--interactive-accent, #7c3aed);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--interactive-accent, #7c3aed) 22%, transparent);
}

#lmx-sidepanel-content-root .lmx-filter-hint {
  color: var(--text-muted, inherit);
  opacity: 0.78;
  font-size: 11px;
  margin-bottom: 6px;
}

#lmx-sidepanel-content-root .lmx-toolbar,
#lmx-sidepanel-content-root .lmx-quickmove {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  margin-bottom: 6px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.16));
  background: var(--background-primary-alt, rgba(120, 120, 120, 0.04));
}

#lmx-sidepanel-content-root .lmx-btn {
  color: var(--text-normal, inherit);
  cursor: pointer;
  transition: background-color 80ms ease, border-color 80ms ease, color 80ms ease, opacity 80ms ease;
}

#lmx-sidepanel-content-root .lmx-btn:hover:not(:disabled) {
  background: var(--background-modifier-hover, rgba(120, 120, 120, 0.14)) !important;
  border-color: var(--background-modifier-border-hover, rgba(120, 120, 120, 0.34)) !important;
}

#lmx-sidepanel-content-root .lmx-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}

#lmx-sidepanel-content-root .lmx-btn:focus-visible,
#lmx-sidepanel-content-root .lmx-help-btn:focus-visible,
#lmx-sidepanel-content-root .lmx-select:focus-visible,
#lmx-sidepanel-content-root .lmx-tree:focus-visible {
  outline: 2px solid var(--interactive-accent, #7c3aed);
  outline-offset: 1px;
}

#lmx-sidepanel-content-root .lmx-btn:disabled,
#lmx-sidepanel-content-root .lmx-select:disabled {
  opacity: 0.42;
  cursor: not-allowed;
}

#lmx-sidepanel-content-root .lmx-btn[aria-pressed="true"] {
  background: var(--interactive-accent-hover, rgba(120, 120, 120, 0.2)) !important;
  border-color: var(--interactive-accent, rgba(120, 120, 120, 0.48)) !important;
  color: var(--text-normal, inherit);
}

#lmx-sidepanel-content-root .lmx-help-btn {
  cursor: pointer;
  transition: background-color 80ms ease, color 80ms ease;
}

#lmx-sidepanel-content-root .lmx-help-btn:hover {
  background: var(--background-modifier-hover, rgba(120, 120, 120, 0.14)) !important;
  color: var(--text-normal, inherit) !important;
}

#lmx-sidepanel-content-root .lmx-preview-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.2));
  background: var(--background-secondary, rgba(120, 120, 120, 0.06));
}

#lmx-sidepanel-content-root .lmx-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: var(--text-muted, inherit);
}

#lmx-sidepanel-content-root .lmx-preview-title {
  font-weight: 600;
  color: var(--text-normal, inherit);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

#lmx-sidepanel-content-root .lmx-preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 64px;
  max-height: 116px;
  padding: 6px;
  border-radius: 5px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.16));
  background-color: var(--background-primary, transparent);
  background-image: radial-gradient(var(--background-modifier-border, rgba(120, 120, 120, 0.22)) 0.75px, transparent 0.75px);
  background-size: 10px 10px;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 90ms ease;
}

#lmx-sidepanel-content-root .lmx-preview-stage:hover {
  border-color: var(--interactive-accent, rgba(120, 120, 120, 0.45));
}

#lmx-sidepanel-content-root .lmx-preview-stage svg {
  display: block;
  max-width: 100%;
  max-height: 104px;
  width: auto;
  height: auto;
}

#lmx-sidepanel-content-root .lmx-preview-empty {
  font-size: 11px;
  color: var(--text-muted, inherit);
  text-align: center;
  padding: 6px 4px;
}

#lmx-sidepanel-content-root .lmx-tree {
  display: flex;
  flex-direction: column;
  gap: 2px;
  scrollbar-width: thin;
}

#lmx-sidepanel-content-root .lmx-virtual-spacer {
  flex-shrink: 0;
  pointer-events: none;
  contain: strict;
}

#lmx-sidepanel-content-root .lmx-row {
  display: flex;
  align-items: center;
  padding-top: 1px;
  padding-bottom: 1px;
  border-radius: 4px;
  transition: background-color 70ms ease, border-color 70ms ease;
}

#lmx-sidepanel-content-root .lmx-row:hover:not([aria-selected="true"]) {
  background: var(--background-modifier-hover, rgba(120, 120, 120, 0.1)) !important;
}

#lmx-sidepanel-content-root .lmx-row-expand {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  box-shadow: none;
  color: var(--text-muted, inherit);
  cursor: pointer;
  flex-shrink: 0;
}

#lmx-sidepanel-content-root .lmx-row-expand:hover {
  background: var(--background-modifier-hover, rgba(120, 120, 120, 0.16));
  color: var(--text-normal, inherit);
}

#lmx-sidepanel-content-root .lmx-row-label {
  flex: 1;
  min-width: 0;
  color: var(--text-normal, inherit);
  padding-right: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

#lmx-sidepanel-content-root .lmx-rename-input {
  flex: 1;
  min-width: 0;
  padding: 1px 4px;
  border-radius: 4px;
  border: 1px solid var(--interactive-accent, #7c3aed);
  background: var(--background-primary, transparent);
  color: var(--text-normal, inherit);
}

#lmx-sidepanel-content-root .lmx-badge {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0 4px;
  border-radius: 999px;
  font-size: 9px;
  line-height: 14px;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
}

#lmx-sidepanel-content-root .lmx-meta-host {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 3px;
  row-gap: 2px;
}

#lmx-sidepanel-content-root .lmx-row-action {
  flex-shrink: 0;
  cursor: pointer;
  color: var(--text-muted, inherit);
  transition: background-color 70ms ease, border-color 70ms ease, color 70ms ease, opacity 70ms ease;
}

#lmx-sidepanel-content-root .lmx-row-action:hover {
  opacity: 1 !important;
  color: var(--text-normal, inherit);
  background: var(--background-modifier-hover, rgba(120, 120, 120, 0.16)) !important;
  border-color: var(--background-modifier-border-hover, rgba(120, 120, 120, 0.34)) !important;
}

#lmx-sidepanel-content-root .lmx-row-action--delete:hover {
  color: var(--text-error, #e5484d) !important;
  border-color: color-mix(in srgb, var(--text-error, #e5484d) 45%, transparent) !important;
}

@media (prefers-reduced-motion: reduce) {
  #lmx-sidepanel-content-root .lmx-btn,
  #lmx-sidepanel-content-root .lmx-help-btn,
  #lmx-sidepanel-content-root .lmx-filter-input,
  #lmx-sidepanel-content-root .lmx-preview-stage,
  #lmx-sidepanel-content-root .lmx-row,
  #lmx-sidepanel-content-root .lmx-row-action {
    transition: none !important;
  }
}
`.trim()

interface StylesheetRefEntry {
  count: number
  styleElement: HTMLStyleElement | null
}

const stylesheetRefsByDocument = new WeakMap<Document, StylesheetRefEntry>()

export const acquireSidepanelStylesheet = (ownerDocument: Document | null): (() => void) => {
  if (!ownerDocument) {
    return () => {}
  }

  let entry = stylesheetRefsByDocument.get(ownerDocument)
  if (!entry) {
    entry = { count: 0, styleElement: null }
    stylesheetRefsByDocument.set(ownerDocument, entry)
  }
  entry.count += 1

  const head = (ownerDocument as Document & { readonly head?: HTMLElement | null }).head ?? null
  if (head && (!entry.styleElement || entry.styleElement.parentElement !== head)) {
    const existing =
      typeof head.querySelector === "function"
        ? (head.querySelector(
            `style[${SIDEPANEL_STYLESHEET_ATTR}="true"]`,
          ) as HTMLStyleElement | null)
        : null
    const styleEl = existing ?? (ownerDocument.createElement("style") as HTMLStyleElement)
    styleEl.setAttribute?.(SIDEPANEL_STYLESHEET_ATTR, "true")
    styleEl.textContent = SIDEPANEL_STYLESHEET_CSS
    if (styleEl.parentElement !== head) {
      head.appendChild(styleEl)
    }
    entry.styleElement = styleEl
  }

  let released = false
  return () => {
    if (released) return
    released = true
    const current = stylesheetRefsByDocument.get(ownerDocument)
    if (!current) return
    current.count = Math.max(0, current.count - 1)
    if (current.count === 0) {
      current.styleElement?.remove()
      current.styleElement = null
      stylesheetRefsByDocument.delete(ownerDocument)
    }
  }
}
