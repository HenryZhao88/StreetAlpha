// Work queue shared by the local detection loop and any machines that join over HTTP.
// A camera handed out is leased; if the worker never reports back the lease expires and
// the camera goes back in the queue, so a laptop closing its lid cannot lose a sweep.
export function createQueue({ leaseSeconds = 120 } = {}) {
  let pending = [];
  const leases = new Map();
  let at = null;
  let sweeping = false;

  return {
    get at() {
      return at;
    },
    get sweeping() {
      return sweeping;
    },
    get remaining() {
      return pending.length + leases.size;
    },
    get queued() {
      return pending.length;
    },
    get inFlight() {
      return leases.size;
    },

    start(cameras, timestamp, isSweep) {
      pending = [...cameras];
      leases.clear();
      at = timestamp;
      sweeping = isSweep;
    },

    take(worker, count) {
      this.reclaim();
      const out = pending.splice(0, count);
      const expires = Date.now() + leaseSeconds * 1000;
      for (const cam of out) leases.set(cam.id, { worker, expires });
      return out;
    },

    done(cameraId) {
      leases.delete(cameraId);
    },

    /** Put anything whose worker went quiet back on the queue. */
    reclaim() {
      const now = Date.now();
      let lost = 0;
      for (const [id, lease] of leases) {
        if (lease.expires < now) {
          leases.delete(id);
          lost += 1;
          pending.push({ id });
        }
      }
      return lost;
    },
  };
}
