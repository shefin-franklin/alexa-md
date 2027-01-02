// Alexa MD service commands for the host account. See LICENSE and NOTICE.
"use strict";

const { Module } = require("../../main");
const { hostOnly } = require("../../lib/utils/guards");
const priv = require("../../lib/services/private");

Module(
  {
    pattern: "services$",
    desc: "Show local service configuration without contacting providers",
    fromMe: true,
    use: "utility",
  },
  async (message) => {
    if (!(await hostOnly(message))) return;
    const status = priv.serviceStatus();
    const lines = Object.entries(status).map(([name, state]) => `• ${name} — ${state}`);
    return message.sendReply(["*Alexa MD service settings*", ...lines].join("\n"));
  }
);
