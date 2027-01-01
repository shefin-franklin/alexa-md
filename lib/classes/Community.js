"use strict";

const Base = require("./Base");
const { expose } = require("./socket.methods");

class Community extends Base {}

module.exports = expose(Community, [
  "communityMetadata",
  "communityCreate",
  "communityCreateGroup",
  "communityLeave",
  "communityUpdateSubject",
  "communityLinkGroup",
  "communityUnlinkGroup",
  "communityFetchLinkedGroups",
  "communityRequestParticipantsList",
  "communityRequestParticipantsUpdate",
  "communityParticipantsUpdate",
  "communityUpdateDescription",
  "communityInviteCode",
  "communityRevokeInvite",
  "communityAcceptInvite",
  "communityRevokeInviteV4",
  "communityAcceptInviteV4",
  "communityGetInviteInfo",
  "communityToggleEphemeral",
  "communitySettingUpdate",
  "communityMemberAddMode",
  "communityJoinApprovalMode",
  "communityFetchAllParticipating",
  "communitySubgroups",
  "communitySubgroupCounts",
  "communityGroupInfo",
  "communityJoinGroup",
  "communityAllowMemberGroupCreation",
  "communitySuggestions",
  "communitySuggestGroup",
  "communityReviewSuggestions",
  "communityTransferOwnership",
]);
