// Copyright (C) 2021-2026 Sourav K (souravkl11)
//
// Part of Raganork-MD, free software under version 3 of the GNU General Public
// License with additional terms. See the LICENSE and NOTICE files.

const { LANGUAGE } = require('../config');
const { existsSync, readFileSync, readdirSync } = require('fs');
const path = require('path');
require('../lib/utils/string-format');
const load = (name) => JSON.parse(readFileSync(path.join(__dirname, name + '.json')));
const english = load('english');
const wanted = LANGUAGE !== 'english' && /^[a-z_-]+$/i.test(LANGUAGE || '') && existsSync(path.join(__dirname, LANGUAGE + '.json')) ? load(LANGUAGE) : english;
// missing keys fall back to english so a partial translation never prints undefined
const json = { ...wanted, STRINGS: {} };
for (const section of new Set([...Object.keys(english.STRINGS), ...Object.keys(wanted.STRINGS || {})]))
  json.STRINGS[section] = { ...english.STRINGS[section], ...(wanted.STRINGS || {})[section] };
function getString(file) { return json['STRINGS'][file]; }
function availableLanguages() {
  return readdirSync(__dirname).filter(file => file.endsWith('.json')).map(file => file.slice(0, -5)).sort();
}
module.exports = { language: json, getString, availableLanguages };
