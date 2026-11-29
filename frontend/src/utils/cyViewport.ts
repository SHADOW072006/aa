import type { Core } from "cytoscape";

/**
 * Clamp zoom around the fitted graph extents and gently keep at least a margin
 * of the graph inside the canvas so panning/zooming never loses nodes off-screen
 * or shrinks the entire network into an unreadable speck.
 */
export function bindSafeCyViewport(cy: Core, fitPadding = 32): void {
  let adjustingPan = false;
  let minZ = 0.28;
  let maxZ = 3.2;

  const applyBoundsFromCurrentFit = () => {
    cy.resize();
    // Temporarily open bounds so fit() always centers cleanly on any graph size
    cy.minZoom(0.05);
    cy.maxZoom(8);
    if (cy.elements().length > 0) {
      cy.fit(undefined, fitPadding);
    }
    const fitZoom = cy.zoom() || 1;
    minZ = Math.min(0.45, Math.max(0.22, fitZoom * 0.75));
    maxZ = Math.max(2.6, Math.min(3.5, fitZoom * 4.5));
    cy.minZoom(minZ);
    cy.maxZoom(maxZ);
    if (cy.zoom() < minZ) {
      cy.zoom({
        level: minZ,
        renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
      });
    }
  };

  const clampPanInScreen = () => {
    if (adjustingPan || cy.elements().length === 0) return;
    const w = cy.width();
    const h = cy.height();
    if (w <= 0 || h <= 0) return;

    const bb = cy.elements().renderedBoundingBox({ includeLabels: false });
    if (!Number.isFinite(bb.w) || !Number.isFinite(bb.h)) return;

    const keepVisibleX = Math.min(96, Math.max(48, bb.w * 0.22));
    const keepVisibleY = Math.min(96, Math.max(48, bb.h * 0.22));

    let dx = 0;
    let dy = 0;

    if (bb.x2 < keepVisibleX) {
      dx = keepVisibleX - bb.x2;
    } else if (bb.x1 > w - keepVisibleX) {
      dx = w - keepVisibleX - bb.x1;
    }

    if (bb.y2 < keepVisibleY) {
      dy = keepVisibleY - bb.y2;
    } else if (bb.y1 > h - keepVisibleY) {
      dy = h - keepVisibleY - bb.y1;
    }

    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      adjustingPan = true;
      try {
        cy.panBy({ x: dx, y: dy });
      } finally {
        adjustingPan = false;
      }
    }
  };

  cy.on("pan", clampPanInScreen);
  cy.one("layoutstop", () => {
    applyBoundsFromCurrentFit();
    clampPanInScreen();
  });
}

/** Zoom smoothly centered on the current viewport, respecting minZoom/maxZoom. */
export function zoomCyCentered(cy: Core | null, factor: number): void {
  if (!cy) return;
  const target = Math.max(cy.minZoom(), Math.min(cy.maxZoom(), cy.zoom() * factor));
  cy.zoom({
    level: target,
    renderedPosition: { x: cy.width() / 2, y: cy.height() / 2 },
  });
}

/** Re-center and fit cleanly while preserving safe zoom bounds. */
export function fitCySafely(cy: Core | null, padding = 32): void {
  if (!cy) return;
  cy.resize();
  if (cy.elements().length === 0) return;
  cy.minZoom(0.05);
  cy.maxZoom(8);
  cy.fit(undefined, padding);
  const fitZoom = cy.zoom() || 1;
  cy.minZoom(Math.min(0.45, Math.max(0.22, fitZoom * 0.75)));
  cy.maxZoom(Math.max(2.6, Math.min(3.5, fitZoom * 4.5)));
}
