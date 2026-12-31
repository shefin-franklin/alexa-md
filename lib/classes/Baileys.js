"use strict";

const Base = require("./Base");
const instances = new WeakMap();

// Only allocate a service when a plugin first reads it on this socket.
const services = Object.freeze({
  group: () => require("./Group"),
  community: () => require("./Community"),
  newsletter: () => require("./Newsletter"),
  business: () => require("./Business"),
  label: () => require("./Label"),
  profile: () => require("./Profile"),
  privacy: () => require("./Privacy"),
  contact: () => require("./Contact"),
  chat: () => require("./Chat"),
  call: () => require("./Call"),
  presence: () => require("./Presence"),
  mediaTransfer: () => require("./MediaTransfer"),
  messaging: () => require("./Messaging"),
  sync: () => require("./Sync"),
  session: () => require("./Session"),
  connection: () => require("./Connection"),
  transport: () => require("./Transport"),
  events: () => require("./Events"),
  status: () => require("./Status"),
  poll: () => require("./Poll"),
  location: () => require("./Location"),
  reaction: () => require("./Reaction"),
  event: () => require("./Event"),
});

class Baileys extends Base {
  static get services() {
    return services;
  }

  static for(client) {
    if (!instances.has(client)) instances.set(client, new Baileys(client));
    return instances.get(client);
  }

  library() {
    return require("./baileys.library").load();
  }
}

for (const [name, load] of Object.entries(services)) {
  Object.defineProperty(Baileys.prototype, name, {
    get() {
      const Type = load();
      const value = new Type(this.client);
      Object.defineProperty(this, name, { value });
      return value;
    },
  });
}

module.exports = Baileys;
