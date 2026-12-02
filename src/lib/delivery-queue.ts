export type DeliveryResult = { ok: boolean; delivered: "sent" | "failed" | "off"; error?: string; temporary?: boolean };
type Job<T> = { data: T; resolve: (r: DeliveryResult) => void; urgent: boolean };

/** One in-flight request; urgent commands bypass debounce, never an older in-flight command. */
export class DeliveryQueue<T> {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending: Job<T> | undefined;
  private jobs: Job<T>[] = [];
  private running = false;
  constructor(private send: (data: T) => Promise<DeliveryResult>, private delay = 400) {}

  submit(data: T, urgent = false): Promise<DeliveryResult> {
    clearTimeout(this.timer);
    this.pending?.resolve({ ok: false, delivered: "off" });
    this.pending = undefined;
    return new Promise((resolve) => {
      const job = { data, resolve, urgent };
      if (urgent) {
        // A queued routine snapshot must not run after a newer command.
        this.jobs = this.jobs.filter((queued) => {
          if (queued.urgent) return true;
          queued.resolve({ ok: false, delivered: "off" });
          return false;
        });
        this.jobs.push(job);
        void this.drain();
      } else {
        this.pending = job;
        this.timer = setTimeout(() => {
          if (!this.pending) return;
          this.jobs.push(this.pending);
          this.pending = undefined;
          void this.drain();
        }, this.delay);
      }
    });
  }

  cancelAll() {
    clearTimeout(this.timer);
    this.pending?.resolve({ ok: false, delivered: "off" });
    this.pending = undefined;
    for (const job of this.jobs) job.resolve({ ok: false, delivered: "off" });
    this.jobs = [];
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    try {
      let job = this.jobs.shift();
      while (job) {
        try { job.resolve(await this.send(job.data)); }
        catch { job.resolve({ ok: false, delivered: "failed" }); }
        job = this.jobs.shift();
      }
    } finally { this.running = false; }
  }
}