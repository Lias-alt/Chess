import { DurableObject } from "cloudflare:workers";
import { PresenceCore } from "./presence-core.mjs";

export class PresenceObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ctx = ctx;
    this.core = new PresenceCore({
      now: Date.now,
      webSocketPair: () => new WebSocketPair(),
    });
  }

  fetch(request) {
    return this.core.fetch(request);
  }
}
