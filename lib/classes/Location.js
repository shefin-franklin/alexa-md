"use strict";

const Base = require("./Base");

class Location extends Base {
  send(jid, latitude, longitude, details, options) {
    if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
        !Number.isFinite(longitude) || Math.abs(longitude) > 180) {
      throw new RangeError("Expected latitude within ±90 and longitude within ±180");
    }
    const location = { ...details, degreesLatitude: latitude, degreesLongitude: longitude };
    return this.api.messaging.sendMessage(jid, { location }, options);
  }

  request(jid, options) {
    return this.api.messaging.sendMessage(jid, { requestLocation: true }, options);
  }
}

module.exports = Location;
