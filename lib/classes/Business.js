"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Business extends Base {
  // Keep the spelling exported by Baileys as well as the standard spelling.
  updateBusinessProfile(profile) {
    return this.updateBussinesProfile(profile);
  }
}

module.exports = expose(Business, [
  "getBusinessProfile",
  "getOrderDetails",
  "getCatalog",
  "getCollections",
  "productCreate",
  "productDelete",
  "productUpdate",
  "updateBussinesProfile",
  "updateCoverPhoto",
  "removeCoverPhoto",
  "getAgents",
  "getChatAssignment",
  "getAssignedChats",
  "assignChat",
  "unassignChat",
  "addOrEditQuickReply",
  "removeQuickReply",
]);
