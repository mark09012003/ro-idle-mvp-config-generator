"use strict";
const fs = require("node:fs");
const path = require("node:path");
const ext = path.resolve(__dirname, "../RO-idle-account-vault");
const { version } = require(path.join(ext, "manifest.json"));
const file = "pq-quick-tabs.user.js";
const url = "https://raw.githubusercontent.com/mark09012003/ro-idle-mvp-config-generator/main/userscripts/" + file;
const script = fs.readFileSync(path.join(ext, "quick-tabs.js"), "utf8").replace(/\r\n/g, "\n");
fs.writeFileSync(path.join(__dirname, file), `// ==UserScript==
// @name         PQ 精簡版八項捷徑
// @namespace    https://github.com/mark09012003/ro-idle-mvp-config-generator
// @version      ${version}
// @description  保留原有捷徑，自動補到八項並保留全部功能。
// @match        https://playpq.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// @downloadURL  ${url}
// @updateURL    ${url}
// ==/UserScript==

${script}`);
