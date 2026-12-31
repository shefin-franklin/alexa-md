"use strict";

const Base = require("./Base");

class Poll extends Base {
  create(jid, poll, options) {
    return this.api.messaging.sendMessage(jid, { poll }, options);
  }

  vote(key, selectedOptions, options) {
    const pollVote = { key, selectedOptions };
    return this.api.messaging.sendMessage(key.remoteJid, { pollVote }, options);
  }

  addOption(key, optionName, options) {
    const addPollOption = { key, optionName };
    return this.api.messaging.sendMessage(key.remoteJid, { addPollOption }, options);
  }

  async results(message) {
    const lib = await this.api.library();
    return lib.getAggregateVotesInPollMessage(message, this.client.user?.id);
  }
}

module.exports = Poll;
