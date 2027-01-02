// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const { getString } = require("./lang");
const Lang = getString("utils");

function parseUptime(seconds) {
  function pad(s) {
    return (s < 10 ? "0" : "") + s;
  }

  const hours = Math.floor(seconds / (60 * 60));
  const minutes = Math.floor((seconds % (60 * 60)) / 60);
  const secs = Math.floor(seconds % 60);

  return Lang.HMS.format(pad(hours), pad(minutes), pad(secs));
}

function isNumeric(n) {
  return !isNaN(parseFloat(n)) && isFinite(n);
}

const { isGroupAdmin } = require("../../core/identity");

async function isAdmin(message, user = null) {
  const own = message.client.user;
  const users = user == null ? [own?.lid, own?.id] : [user];
  return isGroupAdmin(message.client, message.jid, ...users);
}

async function kickMember(client, jid, user) {
  try {
    const result = await client.groupParticipantsUpdate(jid, [user], "remove");
    return result?.[0]?.status === "200";
  } catch (error) {
    console.error("Kick error:", error);
    return false;
  }
}

function mentionjid(jid) {
  return "@" + jid.split("@")[0].split(":")[0] + " ";
}

async function getJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json();
}

function bytesToSize(bytes) {
  const sizes = ["Bytes", "KB", "MB", "GB", "TB"];
  if (bytes == 0) return "0 Byte";
  const i = parseInt(Math.floor(Math.log(bytes) / Math.log(1024)));
  return Math.round(bytes / Math.pow(1024, i), 2) + " " + sizes[i];
}

function isFake(participant, allowed) {
  return !allowed.some((prefix) => participant.startsWith(prefix));
}
async function processOnwa(message, match) {
  try {
    const readMore = String.fromCharCode(8206).repeat(4001);

    const createPossibleNumbersArray = (match) => {
      let ph = match.replace(/\+/g, "");
      const total = ph.length;
      const xn = ph.split("").filter((x) => x === "x").length;
      let lst = 0;

      if (xn === 1) lst = 10;
      if (xn === 2) lst = 100;
      if (xn === 3) lst = 1000;
      if (xn > 3) throw new Error(Lang.TOO_MANY_WILDCARDS);

      const possibleNumbers = [];
      for (let i = 0; i < lst; i++) {
        let rs = "";
        if ((ph.replace(/x/g, "") + i).length === total - 2)
          rs = ph.replace("x", "00" + i);
        if ((ph.replace(/x/g, "") + i).length === total - 1)
          rs = ph.replace("x", "0" + i);
        if ((ph.replace(/x/g, "") + i).length === total)
          rs = ph.replace("x", i);
        rs = rs.replace(/x/g, "");
        possibleNumbers.push(rs);
      }
      return possibleNumbers;
    };

    const getOnwaResult = async (message, match) => {
      const possibleNumbers = createPossibleNumbersArray(match);
      if (!possibleNumbers.length) return Lang.NO_POSSIBLE_NUMBERS;

      const result = { datewise: {}, notonwa: [] };
      const numbersOnWa = (
        await message.client.onWhatsApp(...possibleNumbers)
      ).map((x) => x.jid);
      const numbersNotOnWa = possibleNumbers
        .filter((x) => !numbersOnWa.some((jid) => jid.startsWith(x)))
        .map((e) => "+" + e);

      for (const jid of numbersOnWa) {
        try {
          const { status, setAt } = await message.client.fetchStatus(jid);
          if (status) {
            const date = setAt.toLocaleDateString("en-US", {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            });

            const year = date.split(",")[2]?.trim() || Lang.NO_DATE;
            if (!result.datewise[year]) result.datewise[year] = [];

            result.datewise[year].push({
              status,
              date,
              number: "+" + jid.split("@")[0],
            });
          }
        } catch (error) {
          console.error("Error fetching status:", error);
        }
      }

      result.notonwa = numbersNotOnWa;
      result.onwa = numbersOnWa.map((x) => "+" + x.split("@")[0]);
      return result;
    };

    const result = await getOnwaResult(message, match);
    const notonmsg = Lang.ONWA_NOT_REGISTERED.format(readMore, result.notonwa.join("\n"));

    let msg = "";
    for (const i in result.datewise) {
      msg +=
        `*⭕=== ${i} ===⭕*\n` +
        result.datewise[i]
          .map(
            (e) =>
              Lang.ONWA_ITEM.format(e.number, e.status, e.date),
          )
          .join("\n\n") +
        "\n\n";
    }

    const datewisemsg = Lang.ONWA_DATEWISE.format(readMore, msg);
    const totalnumbersonwa = Lang.ONWA_TOTAL.format(readMore, result.onwa.join("\n"));

    await message.sendReply(datewisemsg);
    await message.sendReply(notonmsg);
    await message.sendReply(totalnumbersonwa);
  } catch (e) {
    await message.sendReply(e.message);
  }
}

const { getBuffer } = require("../../core/net");

module.exports = {
  parseUptime,
  isNumeric,
  isAdmin,
  kickMember,
  mentionjid,
  getJson,
  bytesToSize,
  isFake,
  processOnwa,
  getBuffer,
};
