"use strict";

// Temporary plugin state follows the socket lifetime. Never store authentication here.
const sockets = new WeakMap();

function storageFor(client, namespace) {
  if (typeof namespace !== "string" || !namespace.trim()) throw new TypeError("A plugin namespace is required");
  if (!sockets.has(client)) sockets.set(client, new Map());
  const stores = sockets.get(client);
  if (!stores.has(namespace)) stores.set(namespace, new Map());
  return stores.get(namespace);
}

module.exports = { storageFor };
