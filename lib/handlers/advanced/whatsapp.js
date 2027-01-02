"use strict";

const { register, first, parts, target, fail, say, proposal } = require("./commands");
const { duration } = require("./productivity");
const { read, change } = require("../../database/advanced");

async function image(m) {
  if (!m.reply_message?.image) fail("Reply to an image.");
  return m.reply_message.download("buffer");
}

const privacy = {
  lastseen: ["LastSeen", "all contacts contact_blacklist none"],
  online: ["Online", "all match_last_seen"],
  profile: ["ProfilePicture", "all contacts contact_blacklist none"],
  status: ["Status", "all contacts contact_blacklist none"],
  readreceipts: ["ReadReceipts", "all none"],
  groupadd: ["GroupsAdd", "all contacts contact_blacklist"],
  calls: ["Call", "all known"],
};

async function settings(m, input) {
  const [key, raw] = first(input.toLowerCase());
  if (!input || key === "get" || (key === "status" && !raw)) {
    const data = await m.client.fetchPrivacySettings(true);
    return say(m, Object.entries(data || {}).filter(([, v]) => typeof v === "string").map(([k, v]) => k + " · " + v).join("\n"));
  }
  if (!Object.hasOwn(privacy, key)) fail("Choose " + Object.keys(privacy).join(", "));
  const [method, allowed] = privacy[key];
  const value = raw === "blacklist" ? "contact_blacklist" : raw;
  if (!allowed.split(" ").includes(value)) fail("Choose " + allowed);
  await m.client["update" + method + "Privacy"](value);
  return say(m, key + " updated to " + value);
}

async function channel(m, input) {
  const [op, rest] = first(input);
  const sock = m.client;
  if (op === "create") {
    const [name, description] = parts(rest);
    if (!name) fail("Provide a channel name.");
    const result = await sock.newsletterCreate(name, description);
    return say(m, result.name + " · " + result.id);
  }
  if (op === "info" && rest) {
    const byJid = rest.endsWith("@newsletter");
    const meta = await sock.newsletterMetadata(byJid ? "jid" : "invite", rest.replace(/^https:\/\/whatsapp\.com\/channel\//, ""));
    if (!meta) fail("Channel not found.");
    return say(m, [meta.name, meta.id, meta.description, "Subscribers · " + (meta.subscribers ?? "unknown")].filter(Boolean).join("\n"));
  }
  const [jid, ...body] = rest.split(" ");
  if (!/^\d+@newsletter$/.test(jid)) fail("Use channel create, info, follow, unfollow, mute, unmute or post with the channel ID.");
  const method = new Map([["follow","Follow"], ["unfollow","Unfollow"], ["mute","Mute"], ["unmute","Unmute"]]).get(op);
  if (method) await sock["newsletter" + method](jid);
  else if (op === "post") {
    const text = body.join(" ");
    if (!text && !m.reply_message?.image && !m.reply_message?.video) fail("Provide text or reply to media.");
    const media = m.reply_message?.image ? "image" : m.reply_message?.video ? "video" : null;
    const payload = media ? { [media]: await m.reply_message.download("buffer"), caption: text } : { text };
    await sock.sendMessage(jid, payload);
  } else fail("Unknown channel action.");
  return say(m, "Channel action completed.");
}

async function community(m, input) {
  const [op, args] = first(input);
  const sock = m.client;
  if (op === "create") {
    const [subject, description] = parts(args);
    if (!subject) fail("Provide a community name.");
    const result = await sock.communityCreate(subject, description || "");
    if (!result) fail("WhatsApp did not create the community.");
    return say(m, result.subject + " · " + result.id);
  }
  const [parent, child] = args.split(" ");
  const valid = id => /^[\d-]+@g\.us$/.test(id);
  if (!valid(parent)) fail("Use community create, info, groups, link, unlink or leave with the community ID.");
  if (op === "info") {
    const meta = await sock.communityMetadata(parent);
    return say(m, [meta.subject, meta.id, meta.desc].filter(Boolean).join("\n"));
  }
  if (op === "groups") {
    const { linkedGroups } = await sock.communityFetchLinkedGroups(parent);
    return say(m, linkedGroups.map(g => g.subject + " · " + g.id).join("\n"));
  }
  if (op === "leave") return proposal(m, "Leave " + parent + "?", async current => {
    await current.client.communityLeave(parent);
    return say(current, "Left community.");
  });
  if (!["link", "unlink"].includes(op) || !valid(child)) fail("Supply the community ID followed by the group ID.");
  await sock[op === "link" ? "communityLinkGroup" : "communityUnlinkGroup"](child, parent);
  return say(m, "Community updated.");
}

function install() {
  const add = (name, usage, desc, fn, category = "account") => register(name, usage, desc, category, fn, { self: true });
  add("privacy", "[setting value]", "Inspect or update WhatsApp privacy", settings);
  add("channel", "create|info|follow|unfollow|mute|unmute|post …", "Manage WhatsApp channels", channel);
  add("community", "create|info|groups|link|unlink|leave …", "Manage communities", community);
  for (const [name, field, value] of [["archive","archive",true], ["unarchive","archive",false], ["pinchat","pin",true], ["unpinchat","pin",false], ["star","star",true], ["unstar","star",false], ["clearchat","clear",true], ["mutechat","mute",null]]) {
    add(name, field === "mute" ? "8h|off|forever" : "", "Update chat " + field, async (m, text) => {
      let mod = { [field]: value, lastMessages: [m.data] };
      if (field === "star") {
        const key = m.quoted?.key;
        if (!key?.id) fail("Reply to the message to update.");
        mod = { star: { messages: [{ id: key.id, fromMe: key.fromMe, participant: key.participant }], star: value } };
      }
      if (field === "mute") mod = { mute: text === "off" ? null : text === "forever" ? -1 : Date.now() + duration(text || "8h") };
      const apply = async current => {
        await current.client.chatModify(mod, current.jid);
        return say(current, "Chat updated.");
      };
      if (field === "clear") {
        mod.keepStarred = true;
        return proposal(m, "Clear unstarred messages from this chat on your devices?", apply);
      }
      return apply(m);
    });
  }
  for (const [name, kind] of [["online","available"], ["offline","unavailable"], ["typing","composing"], ["recording","recording"]]) {
    add(name, "", "Set presence to " + kind, async m => {
      const local = ["typing","recording"].includes(name);
      await m.client.sendPresenceUpdate(kind, local ? m.jid : undefined);
      if (local) setTimeout(() => m.client.sendPresenceUpdate("paused", m.jid).catch(() => {}), 4000).unref();
      else return say(m, "Presence updated.");
    });
  }
  add("autotyping", "on|off", "Show composing while processing commands", async (m, text) => {
    if (!["on","off"].includes(text)) fail("Use on or off.");
    await change("settings", s => { s.typing = text === "on"; });
    return say(m, "Auto typing " + text);
  });
  for (const [name, method] of [["setnamebot","updateProfileName"], ["setbio","updateProfileStatus"]]) {
    add(name, "<text>", "Update WhatsApp profile", async (m, text) => {
      if (!text) fail("Enter text.");
      await m.client[method](text);
      return say(m, "Profile updated.");
    });
  }
  for (const name of ["setpp","delpp","setppgc","delppgc"]) {
    add(name, "", "Change or remove a profile picture", async m => {
      const group = name.endsWith("gc");
      if (group) await require("./commands").admin(m);
      const jid = group ? m.jid : m.client.user.id;
      if (name.startsWith("set")) await m.client.updateProfilePicture(jid, await image(m));
      else await m.client.removeProfilePicture(jid);
      return say(m, "Picture updated.");
    });
  }
  add("blocklist", "", "List blocked contacts privately", async m => {
    if (m.isGroup) fail("Use a private chat.");
    return say(m, (await m.client.fetchBlocklist()).join("\n"));
  });
  add("checkwa", "<number>", "Check a single contact", async (m, text) => {
    if (!/^\+?\d{6,15}$/.test(text)) fail("Use one phone number with country code.");
    const [result] = await m.client.onWhatsApp(text.replace(/^\+/, ""));
    return say(m, result?.exists ? result.jid : "No registered contact found.");
  });
  for (const name of ["whois","getbio"]) add(name, "@contact", "Show visible contact details", async (m, text) => {
    const jid = target(m, text);
    const [profile] = await m.client.fetchStatus(jid) || [];
    const bio = profile?.status?.status || (typeof profile?.status === "string" ? profile.status : "No visible bio.");
    return say(m, (name === "whois" ? jid + "\n" : "") + bio);
  });
  add("inspect", "<group invite>", "Preview group invite", async (m, text) => {
    const code = text.replace(/^https:\/\/chat\.whatsapp\.com\//, "").split("?")[0];
    if (!/^[\w-]{10,64}$/.test(code)) fail("Enter a valid group invite.");
    const g = await m.client.groupGetInviteInfo(code);
    return say(m, [g.subject, g.id, g.desc, "Members · " + (g.size ?? g.participants?.length)].filter(Boolean).join("\n"));
  });
  add("business", "enable|disable|status", "Manage business tools on this account", async (m, text) => {
    if (["enable","disable"].includes(text)) await change("settings", s => { s.business = text === "enable"; });
    const enabled = (await read("settings")).business;
    return say(m, "Business tools " + (enabled ? "enabled" : "disabled") + ". WhatsApp Business account required for profile changes.");
  }, "business");
  for (const name of ["catalog","collections"]) add(name, "[number]", "List " + name, async (m, text) => {
    const jid = text || m.mention?.length ? target(m, text) : m.client.user.id.replace(/:\d+@/, "@");
    const items = name === "catalog" ? (await m.client.getCatalog({ jid, limit: 30 })).products : (await m.client.getCollections(jid, 30)).collections;
    return say(m, items.map(item => [item.name, item.id].join(" · ")).join("\n"));
  }, "business");
  for (const name of ["setbiz","coverphoto"]) add(name, name === "setbiz" ? "description|address|email|website <value>" : "[del <id>]", "Update business profile", async (m, text) => {
    if (!(await read("settings")).business) fail("Enable business tools first.");
    const [rawField, value] = first(text);
    const field = rawField === "desc" ? "description" : rawField === "web" ? "website" : rawField;
    if (name === "coverphoto") {
      if (field === "del" || field === "remove") {
        const id = value || (await read("settings")).cover;
        if (!id) fail("Provide the cover photo ID.");
        await m.client.removeCoverPhoto(String(id));
        await change("settings", s => { delete s.cover; });
      } else {
        const id = await m.client.updateCoverPhoto(await image(m));
        await change("settings", s => { s.cover = id; });
      }
    } else {
      if (!["description","address","email","website"].includes(field) || !value) fail("Provide description, address, email or website and a value.");
      await m.client.updateBusinessProfile(field === "website" ? { websites: [value] } : { [field]: value });
    }
    return say(m, "Business profile updated.");
  }, "business");
}

module.exports = { install };
