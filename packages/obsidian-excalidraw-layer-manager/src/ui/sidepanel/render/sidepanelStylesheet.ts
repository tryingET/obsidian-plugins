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

#lmx-sidepanel-content-root .lmx-studio:focus-visible,
#lmx-sidepanel-content-root .lmx-studio :is(input, select, button, summary, ul, .lmx-sample):focus-visible {
  outline: 2px solid var(--interactive-accent, currentColor);
  outline-offset: 2px;
}

#lmx-sidepanel-content-root .lmx-studio [hidden] {
  display: none !important;
}

#lmx-sidepanel-content-root .lmx-studio :is(button, select, input[type=search], summary) {
  max-width: 100%;
  min-height: 32px;
  height: auto;
  white-space: normal;
  font: inherit;
}

#lmx-sidepanel-content-root .lmx-studio :is(summary, fieldset label) {
  cursor: pointer;
  padding-block: 6px;
}

#lmx-sidepanel-content-root .lmx-studio h3 {
  font-size: var(--font-ui-medium, 1.1em);
  margin: 0;
}

#lmx-sidepanel-content-root .lmx-studio :is(p, ul, .lmx-studio-line) {
  margin: 4px 0;
  padding: 0;
}

#lmx-sidepanel-content-root .lmx-studio :is(li, .lmx-studio-line, .lmx-studio-caps) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
  min-width: 0;
  justify-content: space-between;
}

#lmx-sidepanel-content-root .lmx-studio input[type=search] {
  flex: 1 1 9em;
  min-width: 0;
}

#lmx-sidepanel-content-root .lmx-studio li {
  border-top: 1px solid var(--background-modifier-border, currentColor);
  margin: 0;
  padding: 7px 0;
}

#lmx-sidepanel-content-root .lmx-studio li > div {
  flex: 1 1 11em;
  min-width: 0;
}

#lmx-sidepanel-content-root .lmx-studio li > .lmx-studio-caps {
  justify-content: flex-start;
  flex-basis: 9em;
}

#lmx-sidepanel-content-root .lmx-studio .lmx-studio-spoken {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

#lmx-sidepanel-content-root .lmx-studio kbd {
  max-width: 100%;
  padding: 2px 6px;
  border-radius: var(--radius-s, 4px);
  border: 1px solid var(--background-modifier-border-hover, currentColor);
  border-bottom-width: 2px;
  font: inherit;
  font-family: var(--font-monospace, monospace);
  color: var(--text-normal, inherit);
  background: var(--background-secondary, transparent);
  white-space: normal;
  overflow-wrap: anywhere;
}

#lmx-sidepanel-content-root .lmx-studio [data-available=false] kbd {
  border-style: dashed;
}

#lmx-sidepanel-content-root .lmx-studio kbd[data-match=true],
#lmx-sidepanel-content-root .lmx-studio input:checked + kbd {
  font-weight: bold;
  background: var(--background-modifier-active-hover, transparent);
  border-color: var(--interactive-accent, currentColor);
}

#lmx-sidepanel-content-root .lmx-studio button[data-next=true] {
  outline: 1px dashed currentColor;
  font-weight: bold;
}

#lmx-sidepanel-content-root .lmx-studio button[aria-pressed=true] {
  text-decoration: underline;
  text-underline-offset: 3px;
}

#lmx-sidepanel-content-root .lmx-sample {
  white-space: normal;
  cursor: pointer;
  padding: 4px;
  border: 1px solid var(--background-modifier-border, currentColor);
  border-radius: 4px;
}

#lmx-sidepanel-content-root .lmx-sample-maps {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  align-items: end;
  gap: 6px;
}

#lmx-sidepanel-content-root .lmx-sample-maps > div {
  flex: 1 1 7em;
  max-width: 14em;
  min-width: 0;
  text-align: center;
}

#lmx-sidepanel-content-root .lmx-sample-map {
  position: relative;
  container-type: inline-size;
  aspect-ratio: 2;
  overflow: hidden;
  background: var(--background-secondary, transparent);
}

#lmx-sidepanel-content-root .lmx-sample-map > * {
  position: absolute;
  box-sizing: border-box;
  border: 1px solid currentColor;
}

#lmx-sidepanel-content-root .lmx-sample-map > span {
  display: grid;
  place-items: center;
  border-radius: 20%;
  font-size: min(1em, 9cqi);
  line-height: 1;
}

#lmx-sidepanel-content-root .lmx-sample-map > [data-focus=true] {
  outline: 2px solid currentColor;
  outline-offset: 1px;
}

#lmx-sidepanel-content-root .lmx-sample-map > [data-selected=true] {
  font-weight: bold;
  text-decoration: underline;
  background: var(--interactive-accent, Highlight);
  color: var(--text-on-accent, HighlightText);
  outline-color: var(--text-normal, CanvasText);
}

#lmx-sidepanel-content-root .lmx-sample-map > div {
  border-style: dashed;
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
  position: sticky;
  top: 0;
  z-index: 6;
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 2px;
  margin-bottom: 6px;
  padding: 5px 7px;
  border-radius: 6px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.24));
  background: var(--background-primary, #ffffff);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  container-type: inline-size;
}

#lmx-sidepanel-content-root .lmx-preview-card::before {
  content: "";
  position: absolute;
  left: -2px;
  right: -2px;
  top: -9px;
  height: 8px;
  background: var(--background-primary, #ffffff);
}

#lmx-sidepanel-content-root .lmx-preview-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  font-size: 10px;
  line-height: 1.25;
  color: var(--text-muted, inherit);
  min-width: 0;
}

#lmx-sidepanel-content-root .lmx-preview-header-left {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  flex: 1;
}

#lmx-sidepanel-content-root .lmx-preview-badge {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 600;
  line-height: 14px;
  color: var(--text-on-accent, #ffffff);
  background: var(--interactive-accent, #7c3aed);
}

#lmx-sidepanel-content-root .lmx-preview-badge--cursor {
  color: var(--text-normal, inherit);
  background: var(--background-modifier-hover, rgba(120, 120, 120, 0.18));
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.3));
}

#lmx-sidepanel-content-root .lmx-preview-follow-chip {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 9px;
  font-weight: 600;
  line-height: 14px;
  color: var(--interactive-accent, #7c3aed);
  background: color-mix(in srgb, var(--interactive-accent, #7c3aed) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--interactive-accent, #7c3aed) 40%, transparent);
}

#lmx-sidepanel-content-root .lmx-preview-title {
  font-weight: 600;
  font-size: 11px;
  color: var(--text-normal, inherit);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
  border: none;
  padding: 0;
  text-align: left;
  cursor: pointer;
  min-width: 0;
}

#lmx-sidepanel-content-root .lmx-preview-title:hover:not(:disabled) {
  text-decoration: underline;
}

#lmx-sidepanel-content-root .lmx-preview-title:disabled {
  cursor: default;
}

#lmx-sidepanel-content-root .lmx-preview-detail {
  flex-shrink: 0;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

#lmx-sidepanel-content-root .lmx-preview-notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 10px;
  color: var(--text-warning, var(--text-muted, inherit));
  padding: 2px 4px;
  border-radius: 4px;
  background: var(--background-secondary, rgba(120, 120, 120, 0.08));
}

#lmx-sidepanel-content-root .lmx-preview-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 6px;
  align-items: stretch;
}

#lmx-sidepanel-content-root .lmx-preview-grid[data-lmx-single-tile="true"] {
  grid-template-columns: minmax(0, 1fr);
}

@container (max-width: 215px) {
  #lmx-sidepanel-content-root .lmx-preview-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  #lmx-sidepanel-content-root .lmx-preview-grid[data-lmx-single-tile="false"] .lmx-preview-stage {
    display: none !important;
  }
}

#lmx-sidepanel-content-root .lmx-preview-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 60px;
  padding: 4px;
  border-radius: 5px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.18));
  background-color: var(--background-secondary, rgba(120, 120, 120, 0.04));
  background-image: radial-gradient(var(--background-modifier-border, rgba(120, 120, 120, 0.2)) 0.75px, transparent 0.75px);
  background-size: 10px 10px;
  overflow: hidden;
  cursor: pointer;
  transition: border-color 90ms ease, opacity 90ms ease;
}

#lmx-sidepanel-content-root .lmx-preview-stage[data-lmx-preview-pending="true"] {
  opacity: 0.55;
  cursor: default;
}

#lmx-sidepanel-content-root .lmx-preview-stage:hover:not([data-lmx-preview-pending="true"]) {
  border-color: var(--interactive-accent, rgba(120, 120, 120, 0.5));
}

#lmx-sidepanel-content-root .lmx-preview-stage svg {
  display: block;
  max-width: 100%;
  max-height: 52px;
  width: auto;
  height: auto;
}

#lmx-sidepanel-content-root .lmx-preview-empty {
  font-size: 10px;
  color: var(--text-muted, inherit);
  text-align: center;
  padding: 2px 4px;
}

#lmx-sidepanel-content-root .lmx-locator-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 60px;
  width: 100%;
  padding: 2px;
  border-radius: 5px;
  border: 1px solid var(--background-modifier-border, rgba(120, 120, 120, 0.18));
  background: var(--background-secondary, rgba(120, 120, 120, 0.04));
  box-shadow: none;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 90ms ease;
}

#lmx-sidepanel-content-root .lmx-locator-btn:hover:not(:disabled) {
  border-color: var(--interactive-accent, rgba(120, 120, 120, 0.5));
}

#lmx-sidepanel-content-root .lmx-locator-btn:disabled {
  cursor: default;
  opacity: 0.85;
}

#lmx-sidepanel-content-root .lmx-locator-svg {
  display: block;
  width: 100%;
  height: 100%;
}

#lmx-sidepanel-content-root .lmx-locator-frames {
  fill: none;
  stroke: var(--text-faint, rgba(120, 120, 120, 0.38));
  stroke-width: 0.8;
  stroke-dasharray: 2 1.5;
}

#lmx-sidepanel-content-root .lmx-locator-silhouette {
  fill: var(--text-muted, rgba(120, 120, 120, 0.35));
  fill-opacity: 0.42;
  stroke: none;
}

#lmx-sidepanel-content-root .lmx-locator-selection {
  fill: var(--interactive-accent, #7c3aed);
  fill-opacity: 0.72;
  stroke: var(--interactive-accent, #7c3aed);
  stroke-width: 1;
}

#lmx-sidepanel-content-root .lmx-locator-cursor {
  fill: none;
  stroke: var(--text-accent, var(--interactive-accent, #7c3aed));
  stroke-width: 1.5;
}

#lmx-sidepanel-content-root .lmx-locator-viewport {
  fill: color-mix(in srgb, var(--text-normal, #1e1e1e) 6%, transparent);
  stroke: var(--text-normal, #1e1e1e);
  stroke-opacity: 0.75;
  stroke-width: 1.1;
  stroke-dasharray: 2.5 1.5;
}

#lmx-sidepanel-content-root .lmx-row[data-lmx-contains-selection="true"] {
  box-shadow: inset 3px 0 0 var(--interactive-accent, #7c3aed);
}

#lmx-sidepanel-content-root .lmx-row[data-lmx-cover-selected="true"] {
  border-color: color-mix(in srgb, var(--interactive-accent, #7c3aed) 55%, transparent);
  background: color-mix(in srgb, var(--interactive-accent, #7c3aed) 14%, transparent);
}

#lmx-sidepanel-content-root .lmx-contains-badge {
  color: var(--interactive-accent, #7c3aed);
  background: color-mix(in srgb, var(--interactive-accent, #7c3aed) 14%, transparent);
  border: 1px solid color-mix(in srgb, var(--interactive-accent, #7c3aed) 35%, transparent);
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
  min-height: 22px !important;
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
  #lmx-sidepanel-content-root .lmx-locator-btn,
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
