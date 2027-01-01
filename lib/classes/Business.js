"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Business extends Base {}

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
  "upsertChatNote",
  "getCatalogProduct",
  "getCollection",
  "createCollection",
  "updateCollection",
  "deleteCollections",
  "reorderCollections",
  "setProductVisibility",
  "setCartEnabled",
  "refreshCart",
  "updateBusinessProfile",
]);
