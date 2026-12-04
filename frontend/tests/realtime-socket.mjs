// In-memory Phoenix transport for the Supabase SDK used by the browser tests.
export class FixtureRealtimeSocket {
  readyState = 0;
  joins = 0;

  constructor(url) {
    this.url = url;
    queueMicrotask(() => {
      if (this.readyState !== 0) return;
      this.readyState = 1;
      this.onopen?.({});
    });
  }

  send(raw) {
    const [joinRef, ref, topic, event, payload] = JSON.parse(raw);
    let response = {};
    if (event === "phx_join") {
      this.joins++;
      this.subscription = { joinRef, topic, filters: payload.config.postgres_changes };
      response = { postgres_changes: this.subscription.filters.map((filter, i) => ({ ...filter, id: i + 1 })) };
    } else if (event !== "heartbeat" && event !== "phx_leave") return;
    this.receive(joinRef, ref, topic, "phx_reply", { status: "ok", response });
  }

  receive(joinRef, ref, topic, event, payload) {
    queueMicrotask(() => {
      if (this.readyState === 1) this.onmessage?.({ data: JSON.stringify([joinRef, ref, topic, event, payload]) });
    });
  }

  publishRevision(revision) {
    const { joinRef, topic } = this.subscription;
    this.receive(joinRef, null, topic, "postgres_changes", {
      ids: [1],
      data: {
        schema: "public",
        table: "catalog_revision",
        type: "UPDATE",
        columns: [{ name: "revision", type: "int8" }],
        record: { revision },
      },
    });
  }

  interruptSubscription() {
    const { joinRef, topic } = this.subscription;
    this.receive(joinRef, joinRef, topic, "phx_error", {});
  }

  close(code = 1000, reason = "") {
    this.readyState = 3;
    this.onclose?.({ code, reason, wasClean: true });
  }
}
