export class Stats {
  private el: HTMLElement;
  private count = 0;
  private lastMs = 0;
  private emaMs = 0;
  private startedAt = performance.now();
  private lastInferenceAt = 0;
  private inferenceFps = 0;
  device = '?';
  mode = 'continuous';
  lastError = '';
  private lastDetections = 0;
  private lastPersons = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    setInterval(() => this.render(), 500);
  }

  /** EMA-smoothed measured inference rate (detector passes per second). */
  get fps(): number {
    return this.inferenceFps;
  }

  recordDetections(total: number, persons: number) {
    this.lastDetections = total;
    this.lastPersons = persons;
  }

  recordInference(ms: number) {
    this.count++;
    this.lastMs = ms;
    this.emaMs = this.emaMs === 0 ? ms : this.emaMs * 0.9 + ms * 0.1;
    const now = performance.now();
    if (this.lastInferenceAt > 0) {
      const gap = (now - this.lastInferenceAt) / 1000;
      const fps = 1 / gap;
      this.inferenceFps = this.inferenceFps === 0 ? fps : this.inferenceFps * 0.9 + fps * 0.1;
    }
    this.lastInferenceAt = now;
  }

  private heap(): string {
    const mem = (performance as any).memory;
    if (!mem) return 'n/a';
    return `${(mem.usedJSHeapSize / 1048576) | 0} MB`;
  }

  private render() {
    const uptime = ((performance.now() - this.startedAt) / 1000) | 0;
    this.el.textContent = [
      `device  ${this.device}`,
      `mode    ${this.mode}`,
      `inf     #${this.count}`,
      `last    ${this.lastMs.toFixed(0)} ms`,
      `avg     ${this.emaMs.toFixed(0)} ms`,
      `fps     ${this.inferenceFps.toFixed(1)}`,
      `heap    ${this.heap()}`,
      `uptime  ${uptime}s`,
      `dets    ${this.lastDetections} (person: ${this.lastPersons})`,
      ...(this.lastError ? [`ERR     ${this.lastError.slice(0, 60)}`] : []),
    ].join('\n');
  }
}
