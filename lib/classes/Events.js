"use strict";

const Base = require("./Base");

class Events extends Base {
  // Return a disposer for this subscription only, including duplicate listeners.
  on(name, listener) {
    const emitter = this.client.ev;
    const handler = data => listener(data);
    emitter.on(name, handler);
    return () => emitter.off(name, handler);
  }

  once(name, listener) {
    const off = this.on(name, data => {
      off();
      return listener(data);
    });
    return off;
  }

  process(listener) {
    return this.client.ev.process(listener);
  }
}

module.exports = Events;
