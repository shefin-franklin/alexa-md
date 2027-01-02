// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

// Public entry point for installed plugins that use require("../main").
const { Module, commands } = require("./lib/handlers/registry");
const { UserError } = require("./lib/handlers/errors");

module.exports = {
  Module,
  commands,
  UserError,
};
