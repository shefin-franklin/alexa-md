"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Group extends Base {}

module.exports = expose(Group, [
  "groupMetadata",
  "groupCreate",
  "groupLeave",
  "groupUpdateSubject",
  "groupRequestParticipantsList",
  "groupRequestParticipantsUpdate",
  "groupParticipantsUpdate",
  "groupUpdateDescription",
  "groupInviteCode",
  "groupRevokeInvite",
  "groupAcceptInvite",
  "groupRevokeInviteV4",
  "groupAcceptInviteV4",
  "groupGetInviteInfo",
  "groupToggleEphemeral",
  "groupSettingUpdate",
  "groupMemberAddMode",
  "groupAllowAdminReports",
  "groupFetchAdminReports",
  "groupReportMessageToAdmins",
  "groupMemberShareHistoryMode",
  "groupJoinApprovalMode",
  "groupFetchAllParticipating",
  "updateMemberLabel",
  "sendGroupHistory",
  "importGroupHistoryBundle",
  "groupMetadataBatch",
  "groupMembershipRequests",
  "groupCancelMembershipRequests",
  "groupJoinByCode",
  "groupJoinByInvite",
  "groupInvitePicture",
  "groupGetInviteInfoV4",
  "groupMemberLinkMode",
  "groupRestrictForwarded",
]);
