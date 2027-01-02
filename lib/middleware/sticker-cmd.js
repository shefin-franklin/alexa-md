// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const { stickcmd } = require("../database/models/schedules");

module.exports = async function stickerCmd(env, next) {
  if (env.stickerPending) {
    const command = await stickcmd.lookup(env.msg.message.stickerMessage?.fileSha256);
    if (command) env.text = command;
  }
  await next();
};
