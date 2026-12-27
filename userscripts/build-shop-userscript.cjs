#!/usr/bin/env node
"use strict";

const fs = require("node:fs");
const path = require("node:path");
const ext = path.resolve(__dirname, "../RO-idle-account-vault");
const read = file => fs.readFileSync(path.join(ext, file), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
const version = JSON.parse(read("manifest.json")).version;
const file = "pq-shop-enhancer.user.js";
const repo = "mark09012003/ro-idle-mvp-config-generator";
const url = "https://raw.githubusercontent.com/" + repo + "/main/userscripts/" + file;
const header = [
  "// ==UserScript==",
  "// @name         PQ 城鎮商店與 NPC 導覽",
  "// @namespace    https://github.com/" + repo,
  "// @version      " + version,
  "// @description  選擇商人、搜尋店名及 NPC，保留原生購買流程與原版列表。",
  "// @match        https://playpq.com/*",
  "// @run-at       document-idle",
  "// @grant        none",
  "// @noframes",
  "// @downloadURL  " + url,
  "// @updateURL    " + url,
  "// ==/UserScript==",
].join("\n");
const css = JSON.stringify(read("shop-enhancer.css"));
const js = read("shop-enhancer.js");
const inject = [
  "(() => {",
  '  if (document.documentElement.hasAttribute("data-pq-shop-mounted")) return;',
  '  const style = document.createElement("style");',
  "  style.textContent = " + css + ";",
  "  document.head.append(style);",
  "})();",
].join("\n");
fs.writeFileSync(path.join(__dirname, file), [header, inject, js].join("\n\n") + String.fromCharCode(10));
