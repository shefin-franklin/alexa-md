# Baileys 7.4.0 method index for Alexa MD

Every method below belongs to the current socket. Call it through the indicated service, for example `await message.api.group.groupMetadata(message.jid)`. The SDK preserves upstream argument order, return values and errors. A trailing `?` marks an optional argument. Pass the target JID explicitly. Reading a service does not send a request.

The 231 socket methods are grouped by purpose. The 407 module exports, including constants, protocol types and standalone utilities, are available through `await message.api.library()`. The [SDK guide](classes.md) covers the additional helpers, event subscriptions and feature switches. Only use the low-level session, connection and transport methods in trusted integration code. The bot already manages authentication, reconnects and shutdown.

## [message.api.group](../lib/classes/Group.js)

```text
groupMetadata(jid)
groupCreate(subject, participants, options?)
groupLeave(id)
groupUpdateSubject(jid, subject)
groupRequestParticipantsList(jid)
groupRequestParticipantsUpdate(jid, participants, action)
groupParticipantsUpdate(jid, participants, action)
groupUpdateDescription(jid, description?)
groupInviteCode(jid)
groupRevokeInvite(jid)
groupAcceptInvite(code)
groupRevokeInviteV4(groupJid, invitedJid)
groupAcceptInviteV4(key, inviteMessage)
groupGetInviteInfo(code)
groupToggleEphemeral(jid, ephemeralExpiration)
groupSettingUpdate(jid, setting)
groupMemberAddMode(jid, mode)
groupAllowAdminReports(jid, allow)
groupFetchAdminReports(jid)
groupReportMessageToAdmins(jid, messageId)
groupMemberShareHistoryMode(jid, mode)
groupJoinApprovalMode(jid, mode)
groupFetchAllParticipating()
updateMemberLabel(jid, memberLabel, options?)
sendGroupHistory(groupJid, receivers, messages, options?)
importGroupHistoryBundle(message)
groupMetadataBatch(jids)
groupMembershipRequests(jid)
groupCancelMembershipRequests(jid, participants)
groupJoinByCode(code)
groupJoinByInvite(invite, key)
groupInvitePicture(source, type?)
groupGetInviteInfoV4(invite, inviter)
groupMemberLinkMode(jid, mode)
groupRestrictForwarded(jid, enabled)
```

## [message.api.community](../lib/classes/Community.js)

```text
communityMetadata(jid)
communityCreate(subject, body)
communityCreateGroup(subject, participants, parentCommunityJid)
communityLeave(id)
communityUpdateSubject(jid, subject)
communityLinkGroup(groupJid, parentCommunityJid)
communityUnlinkGroup(groupJid, parentCommunityJid)
communityFetchLinkedGroups(jid)
communityRequestParticipantsList(jid)
communityRequestParticipantsUpdate(jid, participants, action)
communityParticipantsUpdate(jid, participants, action)
communityUpdateDescription(jid, description?)
communityInviteCode(jid)
communityRevokeInvite(jid)
communityAcceptInvite(code)
communityRevokeInviteV4(communityJid, invitedJid)
communityAcceptInviteV4(key, inviteMessage)
communityGetInviteInfo(code)
communityToggleEphemeral(jid, ephemeralExpiration)
communitySettingUpdate(jid, setting)
communityMemberAddMode(jid, mode)
communityJoinApprovalMode(jid, mode)
communityFetchAllParticipating()
communitySubgroups(parent, hint?)
communitySubgroupCounts(parent, hint?)
communityGroupInfo(parent, child, hint?)
communityJoinGroup(parent, child, kind?)
communityAllowMemberGroupCreation(parent, allowed)
communitySuggestions(parent, hint)
communitySuggestGroup(parent, proposal)
communityReviewSuggestions(parent, suggestions, action)
communityTransferOwnership(parent, newOwner)
```

## [message.api.newsletter](../lib/classes/Newsletter.js)

```text
newsletterCreate(name, description?)
newsletterUpdate(jid, updates)
newsletterSubscribers(jid)
newsletterMetadata(type, key)
newsletterFollow(jid)
newsletterUnfollow(jid)
newsletterMute(jid)
newsletterUnmute(jid)
newsletterUpdateName(jid, name)
newsletterUpdateDescription(jid, description)
newsletterUpdatePicture(jid, content)
newsletterRemovePicture(jid)
newsletterReactMessage(jid, serverId, reaction?)
newsletterFetchMessages(jid, count, since?, after?, before?)
newsletterAdminCount(jid)
newsletterChangeOwner(jid, newOwnerJid)
newsletterDemote(jid, userJid)
newsletterDelete(jid)
subscribeNewsletterUpdates(jid)
newsletterAdminCapabilities()
```

## [message.api.business](../lib/classes/Business.js)

```text
getBusinessProfile(jid)
getOrderDetails(orderId, tokenBase64, sellerJid?)
getCatalog(options)
getCollections(jid?, limit?)
productCreate(create)
productDelete(productIds)
productUpdate(productId, update)
updateBussinesProfile(args)
updateCoverPhoto(photo)
removeCoverPhoto(id)
getAgents()
getChatAssignment(jid)
getAssignedChats(agent)
assignChat(jid, agent)
unassignChat(jid)
addOrEditQuickReply(quickReply)
removeQuickReply(timestamp)
upsertChatNote(jid, note)
getCatalogProduct(productId, jid?)
getCollection(id, options?)
createCollection(name, productIds, catalogSessionId?)
updateCollection(id, changes, catalogSessionId?)
deleteCollections(ids, catalogSessionId?)
reorderCollections(moves)
setProductVisibility(productId, visible)
setCartEnabled(enabled)
refreshCart(sellerJid, productIds)
updateBusinessProfile(args)
```

## [message.api.label](../lib/classes/Label.js)

```text
addLabel(jid, labels)
addChatLabel(jid, labelId)
removeChatLabel(jid, labelId)
addMessageLabel(jid, messageId, labelId)
removeMessageLabel(jid, messageId, labelId)
reorderLabels(orderedIds)
```

## [message.api.profile](../lib/classes/Profile.js)

```text
profilePictureUrl(jid, type?, timeoutMs?)
updateProfilePicture(jid, content, dimensions?)
removeProfilePicture(jid)
updateProfileStatus(status, options?)
updateProfileName(name)
getUsername()
setUsername(username)
removeUsername()
checkUsernameAvailability(username)
setUsernameKey(key)
removeUsernameKey()
resolveUsername(username, options?)
fetchUsernames(...jids)
learnUsernames(updates)
applySyncedOwnUsername(username)
getKnownUsername(jid)
```

## [message.api.privacy](../lib/classes/Privacy.js)

```text
fetchPrivacySettings(force?)
fetchBlocklist()
updateBlockStatus(jid, action)
updateDisableLinkPreviewsPrivacy(isPreviewsDisabled)
updateCallPrivacy(value)
updateMessagesPrivacy(value)
updateLastSeenPrivacy(value)
updateOnlinePrivacy(value)
updateProfilePicturePrivacy(value)
updateStatusPrivacy(value)
updateReadReceiptsPrivacy(value)
updateGroupsAddPrivacy(value)
updateDefaultDisappearingMode(duration)
fetchPrivacyExceptions(category)
updatePrivacyExceptions(current, changes)
fetchDefaultDisappearingMode()
fetchAccountDisclosures()
```

## [message.api.contact](../lib/classes/Contact.js)

```text
addOrEditContact(jid, contact)
removeContact(jid)
onWhatsApp(...phoneNumber)
fetchStatus(...jids)
fetchDisappearingDuration(...jids)
getBotListV2()
```

## [message.api.chat](../lib/classes/Chat.js)

```text
chatModify(mod, jid)
star(jid, messages, star)
fetchMessageHistory(count, oldestMsgKey, oldestMsgTimestamp)
setFavorites(orderedJids)
reportChat(jid, options)
fetchRecentConversations(conversationCount?, messagesPerConversation?)
```

## [message.api.call](../lib/classes/Call.js)

```text
rejectCall(callId, callFrom)
setCallStanzaHandler(handler)
createCallLink(type, event?, timeoutMs?)
```

## [message.api.presence](../lib/classes/Presence.js)

```text
sendPresenceUpdate(type, toJid?)
presenceSubscribe(toJid)
```

## [message.api.mediaTransfer](../lib/classes/MediaTransfer.js)

```text
refreshMediaConn(forceGet?)
getMediaHost()
getMediaUrl(directPath)
downloadMediaMessage(message, type, options, ctx?)
downloadContentFromMessage(message, type, opts?)
waUploadToServer(encFilePath, opts)
updateMediaMessage(message)
```

## [message.api.messaging](../lib/classes/Messaging.js)

```text
sendMessage(jid, content, options?)
relayMessage(jid, message, options)
sendReceipt(jid, participant, messageIds, type, receiptClass?)
sendReceipts(keys, type)
readMessages(keys, options?)
sendMessageAck(node, errorCode?)
sendRetryRequest(node, forceIncludeKeys?, statusSessionMode?, decodedStatusKind?)
requestPlaceholderResend(messageKey, msgData?)
upsertMessage(msg, type)
unscheduleMessage(jid, key)
upsertInboundMessage(msg, type)
markPlayed(key)
```

## [message.api.sync](../lib/classes/Sync.js)

```text
appPatch(patchCreate)
resyncAppState(collections, isInitialSync)
cleanDirtyBits(type, fromTimestamp?)
executeUSyncQuery(usyncQuery)
getUSyncDevices(jids, useCache, ignoreZeroDevices)
sendPeerDataOperationMessage(pdoMessage)
learnLIDMappings(pairs)
```

## [message.api.session](../lib/classes/Session.js)

```text
issuePrivacyTokens(jids, timestamp?)
assertSessions(jids, force?)
resetGroupSenderKeyMemory(jid)
forgetGroupSenderKey(groupJid, deviceJid)
createParticipantNodes(recipientJids, message, extraAttrs?, dsmMessage?, optional?, patchInteractive?)
uploadPreKeys(count?)
uploadPreKeysToServerIfRequired()
digestKeyBundle()
rotateSignedPreKey()
requestPairingCode(phoneNumber, customPairingCode?)
sendUnifiedSession()
```

## [message.api.connection](../lib/classes/Connection.js)

```text
connect()
disconnect(error?)
destroy(error?)
getStatus()
waitForSocketOpen()
waitForConnectionUpdate(check, timeoutMs?)
logout(msg?)
end(error)
registerSocketEndHandler(handler)
registerConnectionEndHandler(handler)
onUnexpectedError(err, msg)
updateServerTimeOffset(node)
fetchAccountReachoutTimelock()
fetchNewChatMessageCap()
fetchNewChatThreadCap()
```

## [message.api.transport](../lib/classes/Transport.js)

```text
generateMessageTag()
query(node, timeoutMs?)
waitForMessage(msgId, timeoutMs?)
sendRawMessage(data)
sendNode(frame)
sendWAMBuffer(wamBuffer)
```

## [message.api.status](../lib/classes/Status.js)

```text
updateStatusAudience(setting)
updateStatusMute(jid, muted)
```
