import { type Camera, Vector3 } from 'three';

type MapLabel = {
  element: HTMLButtonElement;
  position: Vector3;
  range: number;
};

const controls =
  '.ui-chrome, .overview-controls, .hud-visibility-toggle, .hud-dock-rail, .hud-dock-overflow, .toast';
const gap = 6;

// Keep the places list intact. Only the projected copies compete for space,
// with the HUD first and destinations in their stable list order.
export class MapLabelLayout {
  private readonly point = new Vector3();
  private host?: HTMLElement;
  private camera?: Camera;
  private labels: readonly MapLabel[] = [];
  private bounds?: DOMRect;
  private sizes: DOMRect[] = [];
  private blocked: DOMRect[] = [];
  private placed: DOMRect[] = [];
  private resize?: ResizeObserver;
  private changes?: MutationObserver;
  private observed = new Set<Element>();
  private frame = 0;
  private dirty = true;

  // A stationary opening map can go idle. Recompute after e.g. opening the
  // field notes or restoring the HUD even if the camera has not moved.
  private invalidate = () => {
    this.dirty = true;
    if (!this.camera || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (this.dirty && this.camera && this.host?.parentElement)
        this.layout(this.camera);
    });
  };

  private attach(host: HTMLElement) {
    this.host = host;
    const root = host.parentElement!;
    this.resize = new ResizeObserver(this.invalidate);
    this.changes = new MutationObserver(this.invalidate);
    this.changes.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: [
        'class',
        'hidden',
        'aria-expanded',
        'data-panel-collapsed',
        'data-city-preview',
        'data-opening-phase',
      ],
    });
    // The dock can move without resizing. Do not observe the scene or the
    // labels' own per-frame transform and visibility writes.
    const dock = root.querySelector('.hud-dock-root');
    if (dock)
      this.changes.observe(dock, {
        attributes: true,
        attributeFilter: ['style'],
        subtree: true,
      });
  }

  private measure() {
    const host = this.host!;
    const panels = Array.from(host.parentElement!.querySelectorAll(controls));
    const observed = new Set<Element>([
      host,
      ...this.labels.map((l) => l.element),
      ...panels,
    ]);
    for (const el of this.observed)
      if (!observed.has(el)) this.resize!.unobserve(el);
    for (const el of observed)
      if (!this.observed.has(el)) this.resize!.observe(el);
    this.observed = observed;
    this.bounds = host.getBoundingClientRect();
    this.sizes = this.labels.map((l) => l.element.getBoundingClientRect());
    this.blocked = [];
    for (const panel of panels) {
      const rect = panel.getBoundingClientRect();
      if (
        rect.width &&
        rect.height &&
        getComputedStyle(panel).visibility !== 'hidden'
      )
        this.blocked.push(rect);
    }
    this.dirty = false;
  }

  update(labels: readonly MapLabel[], camera: Camera, enabled: boolean) {
    const host = labels[0]?.element.parentElement;
    if (!host?.parentElement) return;
    if (this.host !== host) {
      this.dispose();
      this.attach(host);
    }
    if (!enabled) {
      if (this.camera || this.labels !== labels)
        for (const label of labels) label.element.style.visibility = 'hidden';
      this.labels = labels;
      this.camera = undefined;
      return;
    }
    if (
      !this.camera ||
      this.labels !== labels ||
      labels.length !== this.sizes.length
    )
      this.dirty = true;
    this.labels = labels;
    this.camera = camera;
    this.layout(camera);
  }

  private layout(camera: Camera) {
    if (this.dirty) this.measure();
    const bounds = this.bounds!;
    if (!bounds.width || !bounds.height) return;
    this.placed.length = 0;
    this.placed.push(...this.blocked);
    for (let i = 0; i < this.labels.length; i++) {
      const { element, position, range } = this.labels[i];
      const p = this.point.copy(position).project(camera);
      const rect = this.sizes[i];
      const x = Math.round(((p.x + 1) * bounds.width) / 2);
      const y = Math.round(((1 - p.y) * bounds.height) / 2);
      rect.x = bounds.left + x - rect.width / 2;
      rect.y = bounds.top + y - rect.height;
      let visible =
        p.z > -1 &&
        p.z < 1 &&
        rect.width > 0 &&
        rect.height > 0 &&
        camera.position.distanceToSquared(position) < range * range &&
        rect.left >= bounds.left + gap &&
        rect.right <= bounds.right - gap &&
        rect.top >= bounds.top + gap &&
        rect.bottom <= bounds.bottom - gap;
      if (visible)
        for (const other of this.placed) {
          if (
            rect.left < other.right + gap &&
            rect.right > other.left - gap &&
            rect.top < other.bottom + gap &&
            rect.bottom > other.top - gap
          ) {
            visible = false;
            break;
          }
        }
      // Keep hidden buttons measurable for zoom and locale changes.
      const visibility = visible ? '' : 'hidden';
      if (element.style.visibility !== visibility)
        element.style.visibility = visibility;
      if (!visible) continue;
      this.placed.push(rect);
      const transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
      if (element.style.transform !== transform)
        element.style.transform = transform;
    }
  }

  dispose() {
    this.resize?.disconnect();
    this.changes?.disconnect();
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    this.observed.clear();
    this.camera = undefined;
    this.host = undefined;
    this.labels = [];
    this.dirty = true;
  }
}
