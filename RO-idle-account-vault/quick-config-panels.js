(function (root) {
  const M = root.QuickConfigModel;
  const S = root.QuickConfigSmart;

  const SKILL_USE_OPTIONS = [
    ["attack", "攻擊"],
    ["buff", "輔助"],
    ["heal", "回復"],
    ["escape", "逃生"],
  ];
  const SKILL_TARGET_OPTIONS = [
    ["", "預設（自己優先）"],
    ["self", "只對自己"],
    ["allies", "只對隊友"],
  ];
  const SKILL_REPEAT_OPTIONS = [
    ["", "持續施放"],
    ["once", "每怪一次"],
  ];
  const UNAVAILABLE_MODES = [
    ["recover", "安全回復"],
    ["fly", "蒼蠅瞬移"],
    ["butterfly", "蝴蝶回城"],
    ["teleport", "瞬移技能"],
  ];
  const EQUIP_SLOTS = [
    ["weapon", "武器"], ["shield", "盾／左手"], ["ammo", "箭矢"],
    ["headTop", "頭上"], ["headMid", "頭中"], ["headLow", "頭下"],
    ["armor", "鎧甲"], ["garment", "披肩"], ["shoes", "鞋子"],
    ["accessory1", "飾品1"], ["accessory2", "飾品2"],
  ];

  function buildCondEditor(ctx, condObj, onCondChange, compact = false) {
    const { el, catalogs, makeNumInput, makeCheckboxRow, makeSelect, buildSmartMapPicker } = ctx;
    const c = condObj && typeof condObj === "object" ? condObj : {};
    const patch = (key, val) => {
      const next = { ...c };
      if (val === undefined || val === null || val === "" || val === 0 || (Array.isArray(val) && !val.length)) {
        delete next[key];
      } else {
        next[key] = val;
      }
      onCondChange(M.cleanCondObject(next));
    };

    const grid = el("div", { class: "qc-grid-2" }, [
      el("label", { class: "qc-field" }, [
        "自己 HP ≥ %",
        makeNumInput(c.hpAbove || 0, 0, 100, (v) => patch("hpAbove", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "自己 HP < %",
        makeNumInput(c.hpBelow || 0, 0, 100, (v) => patch("hpBelow", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "自己 SP ≥ %",
        makeNumInput(c.spAbove || 0, 0, 100, (v) => patch("spAbove", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "自己 SP < %",
        makeNumInput(c.spBelow || 0, 0, 100, (v) => patch("spBelow", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "身邊敵人 ≥ 隻",
        makeNumInput(c.minEnemies || 0, 0, 20, (v) => patch("minEnemies", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "最短間隔 (秒)",
        makeNumInput(c.minIntervalSec || 0, 0, 3600, (v) => patch("minIntervalSec", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "Buff 提前刷新 (秒)",
        makeNumInput(c.refreshBeforeSec || 0, 0, 600, (v) => patch("refreshBeforeSec", v)),
      ]),
      el("label", { class: "qc-field" }, [
        "負重 ≥ %",
        makeNumInput(c.weightAbove || 0, 0, 100, (v) => patch("weightAbove", v)),
      ]),
      !compact ? el("label", { class: "qc-field" }, [
        "目標 HP ≥ %",
        makeNumInput(c.targetHpAbove || 0, 0, 100, (v) => patch("targetHpAbove", v)),
      ]) : null,
      !compact ? el("label", { class: "qc-field" }, [
        "目標 HP < %",
        makeNumInput(c.targetHpBelow || 0, 0, 100, (v) => patch("targetHpBelow", v)),
      ]) : null,
      !compact ? el("label", { class: "qc-field" }, [
        "氣彈 ≥ 顆",
        makeNumInput(c.spheresAtLeast || 0, 0, 5, (v) => patch("spheresAtLeast", v)),
      ]) : null,
      !compact ? el("label", { class: "qc-field" }, [
        "隊友 HP < %",
        makeNumInput(c.allyHpBelow || 0, 0, 100, (v) => patch("allyHpBelow", v)),
      ]) : null,
    ]);

    const triState = (label, key, yesLabel, noLabel) => el("div", { class: "qc-row" }, [
      el("span", { style: "font-size:11.5px;color:var(--dim)" }, [label]),
      makeSelect([["", "不限"], ["true", yesLabel], ["false", noLabel]], c[key] === true ? "true" : c[key] === false ? "false" : "", (v) => {
        patch(key, v === "true" ? true : v === "false" ? false : undefined);
      }),
    ]);

    const extras = el("div", { style: "display:flex;flex-direction:column;gap:4px;margin-top:4px" }, [
      triState("目標 Boss", "boss", "僅限 Boss", "僅非 Boss"),
      triState("交戰狀態", "engaged", "交戰中", "非交戰中"),
      triState("隊伍狀態", "inParty", "在隊伍中", "不在隊伍"),
      triState("城鎮狀態", "inTown", "在城鎮", "不在城鎮"),
      makeCheckboxRow("有同圖隊友死亡", Boolean(c.allyDead), (v) => patch("allyDead", v ? true : undefined)),
      el("div", { class: "qc-field" }, [
        "僅限這些地圖（留空＝不限）",
        Array.isArray(c.maps) && c.maps.length
          ? el("div", { class: "qc-chips" }, c.maps.map((mid) => el("span", { class: "qc-chip is-active" }, [
              catalogs?.mapById?.get(mid)?.name || mid,
              el("button", {
                class: "qc-chip-x",
                type: "button",
                onClick: () => {
                  const next = c.maps.filter((x) => x !== mid);
                  patch("maps", next.length ? next : undefined);
                  ctx.render();
                },
              }, ["×"]),
            ])))
          : null,
        buildSmartMapPicker ? buildSmartMapPicker("", (mid) => {
          if (!mid) return;
          const cur = Array.isArray(c.maps) ? c.maps : [];
          if (!cur.includes(mid)) {
            patch("maps", [...cur, mid]);
            ctx.render();
          }
        }, { actionLabel: "+ 限定", emptyLabel: "+ 搜尋新增限定地圖…", activeSet: new Set(c.maps || []) }) : null,
      ]),
    ]);

    return el("div", { class: "qc-details-body" }, [grid, extras]);
  }

  // ==========================================================================
  // TAB 4: Skills (Full CRUD + Cond + Duel) & Equip Rules (Backpack UIDs)
  // ==========================================================================
  function buildSkillsAndEquipTab(ctx) {
    const {
      el, qstate, catalogs, updateDraft, skillName, itemName, monsterName,
      makeNumInput, makeSelect, makeCheckboxRow,
      buildSmartSkillPicker, buildMonsterListPicker, getTeammateSuggestions,
    } = ctx;
    const d = qstate.draft;
    const learned = qstate.snapshot?.learnedSkills || {};
    const teammates = getTeammateSuggestions ? getTeammateSuggestions() : [];

    const addSkillRule = (sid, opt) => {
      if (!sid || d.skills.length >= 30) return;
      const inferred = S ? S.inferSkillUse(sid) : { use: "attack", percent: 10 };
      const use = opt?.inferredUse || inferred.use;
      const pct = opt?.inferredPercent ?? inferred.percent;
      const maxLv = Number(learned[sid]) || opt?.maxLv || 10;
      updateDraft((cfg) => {
        cfg.skills.push({
          skill: sid,
          lv: M.clampInt(maxLv, 1, 10, 10),
          use,
          percent: pct,
        });
      }, true);
    };

    // 1-click Smart Recommended Skills (unadded active learned skills first!)
    const recSkills = S
      ? S.buildSkillOptions({ catalogs, snapshot: qstate.snapshot, draft: d, recentIds: S.loadRecent("skill") })
          .filter((o) => o.recommended && !d.skills.some((x) => x.skill === o.value))
          .slice(0, 6)
      : [];
    const recSkillBar = recSkills.length
      ? el("div", { class: "qc-rec-bar" }, [
          el("span", { class: "qc-rec-label" }, ["★ 已學快加"]),
          ...recSkills.map((o) => el("button", {
            type: "button",
            class: "qc-chip is-rec",
            disabled: d.skills.length >= 30,
            title: `${o.label} (${o.value}) · ${o.reason} · 自動判別為「${o.badge}」`,
            onClick: () => {
              if (S) S.recordRecent("skill", o.value);
              addSkillRule(o.value, o);
            },
          }, [`+ ${o.label}`, el("span", { class: "qc-chip-meta" }, [o.badge])])),
        ])
      : null;

    const addSkillCombo = buildSmartSkillPicker("", (sid, opt) => addSkillRule(sid, opt), {
      actionLabel: "+ 新增",
      emptyLabel: "+ 搜尋或從推薦新增掛機技能（自動帶入用途與等級）…",
      disabled: d.skills.length >= 30,
      activeSet: new Set(d.skills.map((x) => x.skill)),
    });

    const skillCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "掛機技能規則（完整細項）",
        el("span", { class: "qc-pill-tag" }, [`${d.skills.length}/30`]),
      ]),
      recSkillBar,
      addSkillCombo,
    ].filter(Boolean));

    if (!d.skills.length) {
      skillCard.append(el("span", { class: "qc-hint" }, ["尚無掛機技能規則，可從上方選擇已學技能新增。"]));
    } else {
      d.skills.forEach((sk, idx) => {
        const enabled = sk.enabled !== false;
        const condCount = sk.cond ? Object.keys(sk.cond).length : 0;
        const detKey = `skill_detail_${idx}`;
        const pctLabel = sk.use === "attack" ? "SP≥" : (sk.use === "heal" || sk.use === "escape") ? "HP<" : "";

        const headLine = el("div", { class: "qc-rule-head" }, [
          el("span", { class: "qc-row-wrap", style: "flex:1 1 auto;min-width:0" }, [
            el("input", {
              type: "checkbox",
              checked: enabled,
              title: "啟用／停用",
              onChange: (e) => updateDraft((cfg) => {
                if (e.target.checked) delete cfg.skills[idx].enabled;
                else cfg.skills[idx].enabled = false;
              }, true),
            }),
            el("span", { class: "qc-rule-name", title: `${skillName(sk.skill)} (${sk.skill})` }, [skillName(sk.skill)]),
            condCount ? el("span", { class: "qc-pill-tag warn" }, [`${condCount}條件`]) : null,
          ]),
          el("span", { class: "qc-row-wrap" }, [
            el("button", { class: "btn tiny", type: "button", disabled: idx === 0, title: "上移", onClick: () => updateDraft((cfg) => { cfg.skills = M.moveItem(cfg.skills, idx, idx - 1); }, true) }, ["↑"]),
            el("button", { class: "btn tiny", type: "button", disabled: idx === d.skills.length - 1, title: "下移", onClick: () => updateDraft((cfg) => { cfg.skills = M.moveItem(cfg.skills, idx, idx + 1); }, true) }, ["↓"]),
            el("button", { class: "qc-chip-x", type: "button", title: "刪除", onClick: () => updateDraft((cfg) => { cfg.skills.splice(idx, 1); }, true) }, ["×"]),
          ]),
        ]);

        const quickLine = el("div", { class: "qc-row-wrap" }, [
          makeSelect(SKILL_USE_OPTIONS, sk.use, (v) => updateDraft((cfg) => { cfg.skills[idx].use = v; }, true)),
          el("span", { class: "qc-num-unit" }, [
            "Lv",
            makeNumInput(sk.lv || 1, 1, 10, (v) => updateDraft((cfg) => { cfg.skills[idx].lv = v; })),
          ]),
          pctLabel ? el("span", { class: "qc-num-unit" }, [
            pctLabel,
            makeNumInput(sk.percent ?? 0, 0, 100, (v) => updateDraft((cfg) => { cfg.skills[idx].percent = v; })),
            "%",
          ]) : null,
        ]);

        const detBody = el("div", { class: "qc-details-body" }, [
          el("div", { class: "qc-grid-2" }, [
            el("label", { class: "qc-field" }, [
              "施放對象（輔助／回復）",
              makeSelect(SKILL_TARGET_OPTIONS, sk.target || "", (v) => updateDraft((cfg) => {
                if (v) cfg.skills[idx].target = v; else delete cfg.skills[idx].target;
              })),
            ]),
            el("label", { class: "qc-field" }, [
              "對隊友等級（0=同上）",
              makeNumInput(sk.allyLv || 0, 0, 10, (v) => updateDraft((cfg) => {
                if (v > 0) cfg.skills[idx].allyLv = v; else delete cfg.skills[idx].allyLv;
              })),
            ]),
            el("label", { class: "qc-field" }, [
              "攻擊頻率",
              makeSelect(SKILL_REPEAT_OPTIONS, sk.repeat || "", (v) => updateDraft((cfg) => {
                if (v) cfg.skills[idx].repeat = v; else delete cfg.skills[idx].repeat;
              })),
            ]),
            el("label", { class: "qc-field" }, [
              "同怪最多嘗試（0=不限）",
              makeNumInput(sk.maxAttempts || 0, 0, 50, (v) => updateDraft((cfg) => {
                if (v > 0) cfg.skills[idx].maxAttempts = v; else delete cfg.skills[idx].maxAttempts;
              })),
            ]),
          ]),
          el("label", { class: "qc-field" }, [
            "只對指定隊友施放（點選下方隊友或手動輸入，空=全部隊友）",
            el("input", {
              type: "text",
              class: "qc-search",
              placeholder: "如 神射A, 騎士B",
              value: Array.isArray(sk.allyNames) ? sk.allyNames.join(", ") : "",
              onChange: (e) => updateDraft((cfg) => {
                const names = M.uniqueStrings(e.target.value.split(/[,，]/));
                if (names.length) cfg.skills[idx].allyNames = names; else delete cfg.skills[idx].allyNames;
              }, true),
            }),
            teammates.length ? el("div", { class: "qc-rec-bar", style: "margin-top:3px" }, [
              el("span", { class: "qc-rec-label" }, ["★ 隊友"]),
              ...teammates.slice(0, 8).map((tm) => {
                const on = (sk.allyNames || []).includes(tm.name);
                return el("button", {
                  type: "button",
                  class: `qc-chip ${on ? "is-active" : "is-rec"}`,
                  onClick: () => updateDraft((cfg) => {
                    const cur = Array.isArray(cfg.skills[idx].allyNames) ? cfg.skills[idx].allyNames.slice() : [];
                    const next = cur.includes(tm.name) ? cur.filter((x) => x !== tm.name) : [...cur, tm.name];
                    if (next.length) cfg.skills[idx].allyNames = next; else delete cfg.skills[idx].allyNames;
                  }, true),
                }, [`${on ? "✓ " : "+ "}${tm.name}`]);
              }),
            ]) : null,
          ]),
          makeCheckboxRow("藥水投擲也補生命體（homun）", Boolean(sk.homun), (v) => updateDraft((cfg) => {
            if (v) cfg.skills[idx].homun = true; else delete cfg.skills[idx].homun;
          })),
          el("div", { class: "qc-field" }, [
            "連段下一招（施放本技能後緊接施放）",
            el("div", { class: "qc-row" }, [
              buildSmartSkillPicker(sk.then?.skill || "", (v, opt) => updateDraft((cfg) => {
                if (!v) delete cfg.skills[idx].then;
                else cfg.skills[idx].then = { skill: v, lv: cfg.skills[idx].then?.lv || Number(learned[v]) || opt?.maxLv || 10 };
              }, true), { allowEmpty: true, emptyLabel: "無連段", compact: true }),
              sk.then?.skill ? el("span", { class: "qc-num-unit" }, [
                "Lv",
                makeNumInput(sk.then.lv || 1, 1, 10, (v) => updateDraft((cfg) => {
                  if (cfg.skills[idx].then) cfg.skills[idx].then.lv = v;
                })),
              ]) : null,
            ]),
          ]),
          el("strong", { style: "font-size:11.5px;margin-top:2px" }, ["進階條件積木（cond）"]),
          buildCondEditor(ctx, sk.cond, (nextCond) => updateDraft((cfg) => {
            if (nextCond) cfg.skills[idx].cond = nextCond; else delete cfg.skills[idx].cond;
          })),
        ]);

        const det = el("details", { class: "qc-details", style: "width:100%", open: Boolean(qstate.openDetails[detKey]) }, [
          el("summary", { onClick: () => { qstate.openDetails[detKey] = !det.open; } }, ["細項設定與進階條件", el("span", { style: "font-size:11px;color:var(--dim)" }, ["展開 ▾"])]),
          detBody,
        ]);

        skillCard.append(el("div", { class: `qc-rule-row${enabled ? "" : " is-off"}` }, [headLine, quickLine, det]));
      });
    }

    // Duel skills card
    const duelSkills = d.duel?.skills || [];
    const duelDet = el("details", { class: "qc-details", open: Boolean(qstate.openDetails.duel) }, [
      el("summary", { onClick: () => { qstate.openDetails.duel = !duelDet.open; } }, [
        "好友切磋專用技能（duel）",
        el("span", { class: "qc-pill-tag" }, [`${duelSkills.length} 筆`]),
      ]),
      el("div", { class: "qc-details-body" }, [
        makeCheckboxRow("切磋時只用技能（不普攻）", Boolean(d.duel?.skillOnly), (v) => updateDraft((cfg) => {
          cfg.duel = { skills: cfg.duel?.skills || [], skillOnly: v };
        })),
        ...duelSkills.map((sk, idx) => el("div", { class: "qc-rule-row" }, [
          el("span", { class: "qc-rule-name" }, [skillName(sk.skill)]),
          "Lv",
          makeNumInput(sk.lv || 1, 1, 10, (v) => updateDraft((cfg) => { cfg.duel.skills[idx].lv = v; })),
          "SP≥",
          makeNumInput(sk.percent || 0, 0, 100, (v) => updateDraft((cfg) => { cfg.duel.skills[idx].percent = v; })),
          el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => {
            cfg.duel.skills.splice(idx, 1);
            if (!cfg.duel.skills.length && !cfg.duel.skillOnly) delete cfg.duel;
          }, true) }, ["×"]),
        ])),
        buildSmartSkillPicker("", (sid, opt) => {
          if (!sid || duelSkills.length >= 10) return;
          updateDraft((cfg) => {
            if (!cfg.duel) cfg.duel = { skills: [], skillOnly: false };
            cfg.duel.skills.push({ skill: sid, lv: Number(learned[sid]) || opt?.maxLv || 10, use: opt?.inferredUse || "attack", percent: 10 });
          }, true);
        }, { actionLabel: "+ 切磋", emptyLabel: "+ 搜尋新增切磋技能…", disabled: duelSkills.length >= 10 }),
      ]),
    ]);
    skillCard.append(duelDet);

    // Equip Rules Card (Smart slot-filtered backpack UID selection!)
    const inv = Array.isArray(qstate.snapshot?.inventory) ? qstate.snapshot.inventory : [];
    const job = qstate.snapshot?.job || "";
    const buildSlotEquipPicker = (slot, currentUid, onPick) => {
      const opts = S
        ? S.buildEquipOptions({ slot, inventory: inv, catalogs, job })
        : [["", "（不更換）"], ...inv.map((it) => [String(it.uid), `${itemName(it.itemId)} (#${it.uid})`])].map(([v, l]) => ({ value: v, label: l, tags: ["slot", "all"] }));
      return S
        ? S.createSmartCombobox(el, {
            options: opts,
            value: currentUid ? String(currentUid) : "",
            placeholder: "搜尋裝備名稱、卡片、精煉或 UID…",
            emptyLabel: "（不更換此部位）",
            filters: [
              { id: "slot", label: "★ 符合部位" },
              { id: "all", label: "全部背包" },
            ],
            defaultFilter: "slot",
            maxShown: 45,
            onSelect: (val) => onPick(val ? Number(val) : 0),
          })
        : makeSelect(opts.map((o) => [o.value, o.label]), currentUid ? String(currentUid) : "", (v) => onPick(v ? Number(v) : 0));
    };

    const equipCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "依怪物換裝規則（背包 UID）",
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: d.equipRules.length >= 20,
          onClick: () => updateDraft((cfg) => { cfg.equipRules.push({}); }, true),
        }, ["+ 新增規則"]),
      ]),
      el("p", { class: "qc-hint" }, ["由上往下第一條符合條件的規則生效；留空條件＝全部怪物（預設裝備）。"]),
    ]);

    if (!d.equipRules.length) {
      equipCard.append(el("span", { class: "qc-hint" }, ["尚無換裝規則，點右上「+ 新增規則」建立。"]));
    } else {
      d.equipRules.forEach((eq, idx) => {
        const enabled = eq.enabled !== false;
        const detKey = `equip_detail_${idx}`;
        const descParts = [];
        if (eq.whileSitting) descParts.push("坐下時");
        if (eq.monsters?.length) descParts.push(eq.monsters.slice(0, 2).map(monsterName).join("、") + (eq.monsters.length > 2 ? "…" : ""));
        if (eq.elements?.length) descParts.push(`屬:${eq.elements.join("/")}`);
        if (eq.races?.length) descParts.push(`族:${eq.races.join("/")}`);
        if (eq.sizes?.length) descParts.push(`體:${eq.sizes.join("/")}`);
        if (!descParts.length) descParts.push("預設裝備（全部怪物）");

        const eqHead = el("div", { class: "qc-rule-head" }, [
          el("span", { class: "qc-row-wrap", style: "flex:1 1 auto;min-width:0" }, [
            el("input", {
              type: "checkbox",
              checked: enabled,
              onChange: (e) => updateDraft((cfg) => {
                if (e.target.checked) delete cfg.equipRules[idx].enabled;
                else cfg.equipRules[idx].enabled = false;
              }, true),
            }),
            el("span", { class: "qc-rule-name", title: descParts.join(" · ") }, [`#${idx + 1} ${descParts.join(" · ")}`]),
          ]),
          el("span", { class: "qc-row-wrap" }, [
            el("button", { class: "btn tiny", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.equipRules = M.moveItem(cfg.equipRules, idx, idx - 1); }, true) }, ["↑"]),
            el("button", { class: "btn tiny", type: "button", disabled: idx === d.equipRules.length - 1, onClick: () => updateDraft((cfg) => { cfg.equipRules = M.moveItem(cfg.equipRules, idx, idx + 1); }, true) }, ["↓"]),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.equipRules.splice(idx, 1); }, true) }, ["×"]),
          ]),
        ]);

        const toggleArr = (field, val) => updateDraft((cfg) => {
          const cur = Array.isArray(cfg.equipRules[idx][field]) ? cfg.equipRules[idx][field].slice() : [];
          const next = cur.includes(val) ? cur.filter((x) => x !== val) : [...cur, val];
          if (next.length) cfg.equipRules[idx][field] = next; else delete cfg.equipRules[idx][field];
        }, true);

        const eqMonSearchKey = `equip_mon_${idx}`;
        const eqBody = el("div", { class: "qc-details-body" }, [
          makeCheckboxRow("坐下休息時套用（whileSitting）", Boolean(eq.whileSitting), (v) => updateDraft((cfg) => {
            if (v) cfg.equipRules[idx].whileSitting = true; else delete cfg.equipRules[idx].whileSitting;
          }, true)),
          el("div", { class: "qc-field" }, [
            "指定怪物（空白＝不限，點下方本圖怪物快加）",
            ...(buildMonsterListPicker ? buildMonsterListPicker(
              Array.isArray(eq.monsters) ? eq.monsters : [],
              qstate.itemSearch[eqMonSearchKey] || "",
              (v) => { qstate.itemSearch[eqMonSearchKey] = v; },
              (id) => updateDraft((cfg) => {
                const next = M.toggleIdInList(cfg.equipRules[idx].monsters || [], id);
                if (next.length) cfg.equipRules[idx].monsters = next; else delete cfg.equipRules[idx].monsters;
              }, true),
              "搜尋怪物名稱或 ID 加入換裝目標…"
            ) : []),
          ]),
          el("span", { style: "font-size:11.5px;color:var(--dim)" }, ["屬性條件"]),
          el("div", { class: "qc-chips" }, M.ELEMENTS.map(([eid, ename]) => {
            const on = (eq.elements || []).includes(eid);
            return el("button", { type: "button", class: `qc-chip ${on ? "is-active" : ""}`, onClick: () => toggleArr("elements", eid) }, [ename]);
          })),
          el("span", { style: "font-size:11.5px;color:var(--dim)" }, ["種族條件"]),
          el("div", { class: "qc-chips" }, M.RACES.map(([rid, rname]) => {
            const on = (eq.races || []).includes(rid);
            return el("button", { type: "button", class: `qc-chip ${on ? "is-active" : ""}`, onClick: () => toggleArr("races", rid) }, [rname]);
          })),
          el("span", { style: "font-size:11.5px;color:var(--dim)" }, ["體型條件"]),
          el("div", { class: "qc-chips" }, M.SIZES.map(([sid, sname]) => {
            const on = (eq.sizes || []).includes(sid);
            return el("button", { type: "button", class: `qc-chip ${on ? "is-active" : ""}`, onClick: () => toggleArr("sizes", sid) }, [sname]);
          })),
          el("div", { class: "qc-field" }, [
            "武器（自動篩選背包武器，精煉／插卡優先）",
            buildSlotEquipPicker("weapon", eq.weapon, (uid) => updateDraft((cfg) => {
              if (uid) cfg.equipRules[idx].weapon = uid; else delete cfg.equipRules[idx].weapon;
            })),
          ]),
          el("div", { class: "qc-field" }, [
            "盾牌／左手（自動篩選背包盾牌）",
            buildSlotEquipPicker("shield", eq.shield, (uid) => updateDraft((cfg) => {
              if (uid) cfg.equipRules[idx].shield = uid; else delete cfg.equipRules[idx].shield;
            })),
          ]),
          el("div", { class: "qc-field" }, [
            "箭矢（自動篩選背包箭矢與數量）",
            buildSlotEquipPicker("ammo", eq.ammo, (uid) => updateDraft((cfg) => {
              if (uid) cfg.equipRules[idx].ammo = uid; else delete cfg.equipRules[idx].ammo;
            })),
          ]),
        ]);

        const det = el("details", { class: "qc-details", style: "width:100%", open: Boolean(qstate.openDetails[detKey]) }, [
          el("summary", { onClick: () => { qstate.openDetails[detKey] = !det.open; } }, ["編輯換裝條件與背包裝備", el("span", { style: "font-size:11px;color:var(--dim)" }, ["展開 ▾"])]),
          eqBody,
        ]);

        equipCard.append(el("div", { class: `qc-rule-row${enabled ? "" : " is-off"}` }, [eqHead, det]));
      });
    }

    return [skillCard, equipCard];
  }

  // ==========================================================================
  // TAB 5: Combat/Party/AssistNames + Homun + Pet Capture + Auto Stats
  // ==========================================================================
  function buildPartyPetStatsTab(ctx) {
    const { el, qstate, catalogs, updateDraft, monsterName, makeNumInput, makeSelect, makeCheckboxRow, getTeammateSuggestions } = ctx;
    const d = qstate.draft;
    const teammates = getTeammateSuggestions ? getTeammateSuggestions() : [];

    const combatPartyCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, ["戰鬥・組隊・停止條件"]),
      el("div", { class: "qc-row" }, [
        makeCheckboxRow("只用技能（不普攻）", d.combat.skillOnly, (v) => updateDraft((cfg) => { cfg.combat.skillOnly = v; })),
        makeSelect(UNAVAILABLE_MODES, d.combat.unavailable, (v) => updateDraft((cfg) => { cfg.combat.unavailable = v; })),
      ]),
      el("div", { class: "qc-row-wrap" }, [
        makeCheckboxRow("組隊主動協助打怪", d.partyAssist, (v) => updateDraft((cfg) => { cfg.partyAssist = v; })),
        makeCheckboxRow("協助略過逃生怪", Boolean(d.partyAssistSkipEscape), (v) => updateDraft((cfg) => {
          if (v) cfg.partyAssistSkipEscape = true; else delete cfg.partyAssistSkipEscape;
        })),
        makeCheckboxRow("組隊自動輔助／補血", d.partySupport, (v) => updateDraft((cfg) => { cfg.partySupport = v; })),
        makeCheckboxRow("狂暴狀態自動開", d.autoBerserk, (v) => updateDraft((cfg) => { cfg.autoBerserk = v; })),
      ]),
      el("label", { class: "qc-field" }, [
        "只協助這些隊友打怪（點選下方隊友或輸入名稱，空=全部隊友）",
        el("input", {
          type: "text",
          class: "qc-search",
          placeholder: "如 主坦騎士, 神射輸出",
          value: Array.isArray(d.partyAssistNames) ? d.partyAssistNames.join(", ") : "",
          onChange: (e) => updateDraft((cfg) => {
            const list = M.uniqueStrings(e.target.value.split(/[,，]/));
            if (list.length) cfg.partyAssistNames = list; else delete cfg.partyAssistNames;
          }, true),
        }),
        teammates.length ? el("div", { class: "qc-rec-bar", style: "margin-top:3px" }, [
          el("span", { class: "qc-rec-label" }, ["★ 同帳／帳號櫃"]),
          ...teammates.slice(0, 8).map((tm) => {
            const on = (d.partyAssistNames || []).includes(tm.name);
            return el("button", {
              type: "button",
              class: `qc-chip ${on ? "is-active" : "is-rec"}`,
              title: `${tm.name}（${tm.source}）`,
              onClick: () => updateDraft((cfg) => {
                const cur = Array.isArray(cfg.partyAssistNames) ? cfg.partyAssistNames.slice() : [];
                const next = cur.includes(tm.name) ? cur.filter((x) => x !== tm.name) : [...cur, tm.name];
                if (next.length) cfg.partyAssistNames = next; else delete cfg.partyAssistNames;
              }, true),
            }, [`${on ? "✓ " : "+ "}${tm.name}`]);
          }),
        ]) : null,
      ]),
      el("div", { class: "qc-row" }, [
        makeCheckboxRow("死後自動復掛", d.autoResumeAfterDeath, (v) => updateDraft((cfg) => { cfg.autoResumeAfterDeath = v; })),
        el("span", { class: "qc-num-unit" }, [
          "連死上限",
          makeNumInput(d.deathLimit, 0, 99, (v) => updateDraft((cfg) => { cfg.deathLimit = v; })),
          "次",
        ]),
      ]),
      el("div", { class: "qc-row-wrap" }, [
        makeCheckboxRow("負重 90% 停掛", d.stopOnOverweight, (v) => updateDraft((cfg) => { cfg.stopOnOverweight = v; })),
        makeCheckboxRow("無收益停掛", d.stopOnNoIncome, (v) => updateDraft((cfg) => { cfg.stopOnNoIncome = v; })),
      ]),
      el("div", { class: "qc-grid-2" }, [
        el("label", { class: "qc-field" }, [
          "達 Base Lv 停掛（0=不限）",
          makeNumInput(d.stopAtLv?.base || 0, 0, 99, (v) => updateDraft((cfg) => {
            const next = { ...(cfg.stopAtLv || {}) };
            if (v > 0) next.base = v; else delete next.base;
            if (Object.keys(next).length) cfg.stopAtLv = next; else delete cfg.stopAtLv;
          })),
        ]),
        el("label", { class: "qc-field" }, [
          "達 Job Lv 停掛（0=不限）",
          makeNumInput(d.stopAtLv?.job || 0, 0, 70, (v) => updateDraft((cfg) => {
            const next = { ...(cfg.stopAtLv || {}) };
            if (v > 0) next.job = v; else delete next.job;
            if (Object.keys(next).length) cfg.stopAtLv = next; else delete cfg.stopAtLv;
          })),
        ]),
      ]),
    ]);

    // Homun card
    const homunSkillSel = makeSelect(M.HOMUN_SKILLS, M.HOMUN_SKILLS[0][0], () => {});
    const homunCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, ["人工生命體（鍊金／創造）"]),
      el("div", { class: "qc-grid-2" }, [
        el("label", { class: "qc-field" }, [
          "飢餓 ≤ 自動餵食",
          makeNumInput(d.homun.feedBelow, 1, 90, (v) => updateDraft((cfg) => { cfg.homun.feedBelow = v; })),
        ]),
        el("label", { class: "qc-field" }, [
          "生命體 HP ≥ % 才出戰",
          makeNumInput(d.homun.fightAboveHp, 0, 99, (v) => updateDraft((cfg) => { cfg.homun.fightAboveHp = v; })),
        ]),
      ]),
      makeCheckboxRow("無食物且飢餓危險時自動安息", d.homun.restWhenStarving, (v) => updateDraft((cfg) => { cfg.homun.restWhenStarving = v; })),
      ...(d.homun.skills || []).map((hs, idx) => {
        const label = (M.HOMUN_SKILLS.find((x) => x[0] === hs.skill) || [hs.skill, hs.skill])[1];
        return el("div", { class: "qc-rule-row" }, [
          el("span", { class: "qc-rule-name" }, [label]),
          el("span", { class: "qc-num-unit" }, ["Lv", makeNumInput(hs.lv || 5, 1, 5, (v) => updateDraft((cfg) => { cfg.homun.skills[idx].lv = v; }))]),
          el("span", { class: "qc-num-unit" }, ["%", makeNumInput(hs.percent || 0, 0, 100, (v) => updateDraft((cfg) => { cfg.homun.skills[idx].percent = v; }))]),
          el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.homun.skills.splice(idx, 1); }, true) }, ["×"]),
        ]);
      }),
      el("div", { class: "qc-row" }, [
        homunSkillSel,
        el("button", {
          class: "btn tiny",
          type: "button",
          disabled: (d.homun.skills || []).length >= 8,
          onClick: () => updateDraft((cfg) => {
            cfg.homun.skills.push({ skill: homunSkillSel.value, lv: 5, percent: 20 });
          }, true),
        }, ["+ 加生命體技"]),
      ]),
    ]);

    // Pet Capture card (with current/rotation monster smart chips + fuzzy search)
    const petCapList = d.pet.capture || [];
    const petCapIds = new Set(petCapList.map((x) => Number(x.monsterId)));
    const addPetCap = (mid) => updateDraft((cfg) => {
      if (!Array.isArray(cfg.pet.capture)) cfg.pet.capture = [];
      if (cfg.pet.capture.length < 8 && !cfg.pet.capture.some((x) => x.monsterId === mid)) {
        cfg.pet.capture.push({ monsterId: mid, hpBelow: 30 });
      }
    }, true);
    const petRecMons = S
      ? S.buildMonsterOptions({ catalogs, draft: d, recentIds: S.loadRecent("monster") })
          .filter((m) => m.recommended && !petCapIds.has(m.numId))
          .slice(0, 6)
      : [];
    const petRecBar = petRecMons.length
      ? el("div", { class: "qc-rec-bar" }, [
          el("span", { class: "qc-rec-label" }, ["★ 本圖怪物"]),
          ...petRecMons.map((m) => el("button", {
            type: "button",
            class: "qc-chip is-rec",
            disabled: petCapList.length >= 8,
            onClick: () => { if (S) S.recordRecent("monster", m.numId); addPetCap(m.numId); },
          }, [`+ ${m.label}`])),
        ])
      : null;

    const petMonSearchBox = el("div", { class: "qc-picker-results", hidden: true });
    const petMonInput = el("input", {
      type: "search",
      class: "qc-search",
      placeholder: "搜尋怪物名稱或 ID 加入自動捕捉…",
      onInput: (e) => {
        petMonSearchBox.replaceChildren();
        const kw = e.target.value.trim();
        if (!kw) { petMonSearchBox.hidden = true; return; }
        petMonSearchBox.hidden = false;
        const scored = [];
        for (const m of catalogs.monsters) {
          const sc = S ? S.scoreTextMatch(kw, m.name, [String(m.id)]) : (m.name.toLowerCase().includes(kw.toLowerCase()) || String(m.id).includes(kw) ? 60 : 0);
          if (sc > 0) scored.push({ m, sc });
        }
        scored.sort((a, b) => (b.sc - a.sc) || a.m.id - b.m.id);
        const matches = scored.slice(0, 15).map((x) => x.m);
        if (!matches.length) { petMonSearchBox.append(el("span", { class: "qc-hint" }, ["找不到符合怪物"])); return; }
        matches.forEach((m) => {
          petMonSearchBox.append(el("div", { class: "qc-picker-item" }, [
            el("span", { class: "qc-picker-name" }, [`${m.name} #${m.id}`]),
            el("button", {
              class: "btn tiny primary",
              type: "button",
              onClick: () => { if (S) S.recordRecent("monster", m.id); addPetCap(m.id); },
            }, ["+ 捕捉"]),
          ]));
        });
      },
    });
    const petCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "寵物自動捕捉",
        el("span", { class: "qc-pill-tag" }, [`${petCapList.length}/8`]),
      ]),
      ...petCapList.map((r, idx) => el("div", { class: "qc-rule-row" }, [
        el("input", {
          type: "checkbox",
          checked: r.enabled !== false,
          onChange: (e) => updateDraft((cfg) => {
            if (e.target.checked) delete cfg.pet.capture[idx].enabled;
            else cfg.pet.capture[idx].enabled = false;
          }, true),
        }),
        el("span", { class: "qc-rule-name" }, [monsterName(r.monsterId)]),
        el("span", { class: "qc-num-unit" }, [
          "HP<",
          makeNumInput(r.hpBelow || 30, 1, 100, (v) => updateDraft((cfg) => { cfg.pet.capture[idx].hpBelow = v; })),
          "%",
        ]),
        el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.pet.capture.splice(idx, 1); }, true) }, ["×"]),
      ])),
      petRecBar,
      petMonInput,
      petMonSearchBox,
    ].filter(Boolean));

    // Auto Stats card
    const addStatSel = makeSelect(M.STAT_KEYS.map((s) => [s.id, s.label]), "str", () => {});
    let addStatTarget = 50;
    const addStatNum = makeNumInput(50, 1, 99, (v) => { addStatTarget = v; });

    const statsCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "六圍自動配點順序",
        makeCheckboxRow("啟用", d.statsAddAuto.enabled, (v) => updateDraft((cfg) => { cfg.statsAddAuto.enabled = v; })),
      ]),
      ...(d.statsAddAuto.list || []).map((row, idx) => el("div", { class: "qc-rule-row" }, [
        el("span", { class: "qc-rule-name" }, [`#${idx + 1} ${String(row.stat || "").toUpperCase()} → 目標`]),
        makeNumInput(row.target || 10, 1, 99, (v) => updateDraft((cfg) => { cfg.statsAddAuto.list[idx].target = v; })),
        el("button", { class: "btn tiny", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list = M.moveItem(cfg.statsAddAuto.list, idx, idx - 1); }, true) }, ["↑"]),
        el("button", { class: "btn tiny", type: "button", disabled: idx === d.statsAddAuto.list.length - 1, onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list = M.moveItem(cfg.statsAddAuto.list, idx, idx + 1); }, true) }, ["↓"]),
        el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.statsAddAuto.list.splice(idx, 1); }, true) }, ["×"]),
      ])),
      el("div", { class: "qc-row" }, [
        addStatSel,
        el("span", { class: "qc-num-unit" }, ["目標", addStatNum]),
        el("button", {
          class: "btn tiny primary",
          type: "button",
          onClick: () => updateDraft((cfg) => {
            cfg.statsAddAuto.list.push({ stat: addStatSel.value, target: addStatTarget });
          }, true),
        }, ["+ 新增"]),
      ]),
    ]);

    return [combatPartyCard, homunCard, petCard, statsCard];
  }

  // ==========================================================================
  // TAB 6: Profile CRUD + JSON Export/Import + ProfileSwitch + Macros
  // ==========================================================================
  function buildMacrosAndProfilesTab(ctx) {
    const {
      el, qstate, updateDraft, runInstantCommand, loadCharacter, setStatus,
      makeNumInput, makeSelect, makeCheckboxRow,
      buildSmartMapPicker, buildSmartSkillPicker, buildSmartItemSinglePicker,
    } = ctx;
    const d = qstate.draft;
    const profiles = Array.isArray(qstate.snapshot?.profiles) ? qstate.snapshot.profiles : [];
    const profNames = profiles.map((p) => p.name);

    // 1. Profile Manager + JSON Export/Import
    const newProfInput = el("input", {
      type: "text",
      class: "qc-search",
      placeholder: "輸入配置名稱（如 01、練功、掛王）…",
      maxlength: 20,
    });
    const jsonFileInput = el("input", {
      type: "file",
      accept: ".json,application/json",
      hidden: true,
      onChange: async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        try {
          const parsed = M.parseImportedAutoConfigJson(await file.text());
          const next = M.ensureDraftShape({ ...d, ...parsed.config });
          qstate.draft = next;
          setStatus(`✓ 已載入 JSON「${parsed.name}」到草稿，確認後請點底部「套用設定」`, "ok");
          ctx.render();
        } catch (err) {
          setStatus(`匯入 JSON 失敗：${err?.message || String(err)}`, "error");
        }
      },
    });

    const profCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "配置檔管理與 JSON 匯出入",
        el("span", { class: "qc-pill-tag" }, [`${profiles.length}/10`]),
      ]),
      el("div", { class: "qc-row" }, [
        newProfInput,
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: qstate.busy,
          onClick: async () => {
            const name = newProfInput.value.trim();
            if (!name) return setStatus("請先輸入配置檔名稱", "error");
            if (profiles.length >= 10 && !profNames.includes(name)) return setStatus("已達 10 份配置檔上限，請先刪除舊檔或覆寫同名檔", "error");
            const merged = M.mergeConfigChanges(qstate.baseConfig, qstate.draft, qstate.snapshot?.config || qstate.draft);
            await runInstantCommand({ type: "profileSave", name, config: merged }, `另存配置檔「${name}」`);
            await loadCharacter(qstate.charId, qstate.charName);
          },
        }, ["另存目前"]),
      ]),
      ...profiles.map((p) => {
        const isCur = p.name === qstate.snapshot?.activeProfile;
        return el("div", { class: "qc-rule-row" }, [
          el("span", { class: "qc-rule-name" }, [`${p.name}${isCur ? "（目前）" : ""}`]),
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: qstate.busy,
            onClick: async () => {
              await runInstantCommand({ type: "profileApply", name: p.name }, `套用配置「${p.name}」`);
              await loadCharacter(qstate.charId, qstate.charName);
            },
          }, ["套用"]),
          el("button", {
            class: "btn tiny",
            type: "button",
            disabled: qstate.busy,
            onClick: async () => {
              const merged = M.mergeConfigChanges(qstate.baseConfig, qstate.draft, qstate.snapshot?.config || qstate.draft);
              await runInstantCommand({ type: "profileSave", name: p.name, config: merged }, `覆寫配置「${p.name}」`);
              await loadCharacter(qstate.charId, qstate.charName);
            },
          }, ["覆寫"]),
          el("button", {
            class: "qc-chip-x",
            type: "button",
            title: "刪除此配置檔",
            disabled: qstate.busy,
            onClick: async () => {
              if (!window.confirm(`確定要刪除配置檔「${p.name}」？`)) return;
              await runInstantCommand({ type: "profileDelete", name: p.name }, `刪除配置「${p.name}」`);
              await loadCharacter(qstate.charId, qstate.charName);
            },
          }, ["×"]),
        ]);
      }),
      el("div", { class: "qc-row-wrap", style: "margin-top:2px" }, [
        el("button", {
          class: "btn tiny",
          type: "button",
          onClick: () => {
            const payload = M.exportAutoConfigJson(d, { name: qstate.charName || "帳號櫃匯出", job: qstate.snapshot?.job || "" });
            const blob = new Blob([JSON.stringify(payload, null, 2) + "\n"], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `${(qstate.charName || "char").replace(/[\\/:*?"<>|]/g, "_")}.ro-idle.json`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(url), 1500);
            setStatus("✓ 已匯出目前設定 JSON 檔", "ok");
          },
        }, ["⬇ 匯出 JSON"]),
        el("button", {
          class: "btn tiny",
          type: "button",
          onClick: () => jsonFileInput.click(),
        }, ["⬆ 匯入 JSON 檔"]),
        jsonFileInput,
      ]),
    ]);

    // 2. ProfileSwitch rules
    const psCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "自動切換配置檔規則（profileSwitch）",
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: d.profileSwitch.length >= 10 || !profNames.length,
          onClick: () => updateDraft((cfg) => {
            cfg.profileSwitch.push({ profile: profNames[0] || "01", cond: { weightAbove: 70 } });
          }, true),
        }, ["+ 新增"]),
      ]),
    ]);
    if (!d.profileSwitch.length) {
      psCard.append(el("span", { class: "qc-hint" }, ["尚無自動切換規則（規則整隻角色共用，不會隨切檔覆蓋）。"]));
    } else {
      d.profileSwitch.forEach((ps, idx) => {
        const detKey = `ps_${idx}`;
        const det = el("details", { class: "qc-details", style: "width:100%", open: Boolean(qstate.openDetails[detKey]) }, [
          el("summary", { onClick: () => { qstate.openDetails[detKey] = !det.open; } }, ["編輯觸發條件", el("span", { style: "font-size:11px;color:var(--dim)" }, ["展開 ▾"])]),
          buildCondEditor(ctx, ps.cond, (nextCond) => updateDraft((cfg) => {
            if (nextCond) cfg.profileSwitch[idx].cond = nextCond; else delete cfg.profileSwitch[idx].cond;
          }), true),
        ]);
        psCard.append(el("div", { class: `qc-rule-row${ps.enabled === false ? " is-off" : ""}` }, [
          el("div", { class: "qc-rule-head" }, [
            el("span", { class: "qc-row-wrap" }, [
              el("input", {
                type: "checkbox",
                checked: ps.enabled !== false,
                onChange: (e) => updateDraft((cfg) => {
                  if (e.target.checked) delete cfg.profileSwitch[idx].enabled; else cfg.profileSwitch[idx].enabled = false;
                }, true),
              }),
              "切到",
              makeSelect(profNames.map((n) => [n, n]), ps.profile, (v) => updateDraft((cfg) => { cfg.profileSwitch[idx].profile = v; })),
            ]),
            el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.profileSwitch.splice(idx, 1); }, true) }, ["×"]),
          ]),
          det,
        ]));
      });
    }

    // 3. Event Macros
    const macroCard = el("div", { class: "qc-card" }, [
      el("h3", { class: "qc-card-title" }, [
        "事件巨集（macros）",
        el("button", {
          class: "btn tiny primary",
          type: "button",
          disabled: d.macros.length >= 10,
          onClick: () => updateDraft((cfg) => {
            cfg.macros.push({ name: `巨集 ${cfg.macros.length + 1}`, cooldownSec: 30, steps: [{ do: "town", storage: true }] });
          }, true),
        }, ["+ 新增巨集"]),
      ]),
    ]);
    if (!d.macros.length) {
      macroCard.append(el("span", { class: "qc-hint" }, ["尚無事件巨集（最多 10 條，每條最多 10 步驟）。"]));
    } else {
      d.macros.forEach((mc, idx) => {
        const enabled = mc.enabled !== false;
        const detKey = `macro_${idx}`;
        const steps = Array.isArray(mc.steps) ? mc.steps : [];

        const stepList = el("div", { style: "display:flex;flex-direction:column;gap:4px" }, steps.map((st, sIdx) => {
          const valWidgets = [];
          if (st.do === "wait") {
            valWidgets.push(el("span", { class: "qc-num-unit" }, [makeNumInput(st.sec || 3, 1, 600, (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].sec = v; })), "秒"]));
          } else if (st.do === "profile") {
            valWidgets.push(makeSelect(profNames.length ? profNames.map((n) => [n, n]) : [["01", "01"]], st.name || "01", (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].name = v; })));
          } else if (st.do === "map") {
            valWidgets.push(buildSmartMapPicker
              ? buildSmartMapPicker(st.mapId || "", (mid) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].mapId = mid; }, true), { emptyLabel: "選擇目標地圖…" })
              : el("input", { type: "text", class: "qc-search", style: "width:110px", placeholder: "地圖代碼", value: st.mapId || "", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].mapId = e.target.value.trim(); }) })
            );
          } else if (st.do === "town") {
            valWidgets.push(makeCheckboxRow("順便開倉", Boolean(st.storage), (v) => updateDraft((cfg) => {
              if (v) cfg.macros[idx].steps[sIdx].storage = true; else delete cfg.macros[idx].steps[sIdx].storage;
            })));
          } else if (st.do === "item" || st.do === "equip") {
            valWidgets.push(buildSmartItemSinglePicker
              ? buildSmartItemSinglePicker(st.itemId || 0, st.do === "equip" ? "macroEquip" : "macroItem", (iid) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].itemId = iid; }, true), { emptyLabel: st.do === "equip" ? "搜尋裝備…" : "搜尋道具…" })
              : el("span", { class: "qc-num-unit" }, ["ID", makeNumInput(st.itemId || 0, 1, 99999, (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].itemId = v; }), true)])
            );
          } else if (st.do === "unequip") {
            valWidgets.push(makeSelect(EQUIP_SLOTS, st.slot || "weapon", (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].slot = v; })));
          } else if (st.do === "skill") {
            valWidgets.push(buildSmartSkillPicker
              ? buildSmartSkillPicker(st.skill || "", (sid, opt) => updateDraft((cfg) => {
                  cfg.macros[idx].steps[sIdx].skill = sid;
                  if (opt?.maxLv) cfg.macros[idx].steps[sIdx].lv = M.clampInt(opt.maxLv, 1, 10, 10);
                }, true), { emptyLabel: "搜尋技能…" })
              : el("input", { type: "text", class: "qc-search", style: "width:95px", placeholder: "技能ID", value: st.skill || "", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].skill = e.target.value.trim(); }) })
            );
            valWidgets.push(el("span", { class: "qc-num-unit" }, ["Lv", makeNumInput(st.lv || 1, 1, 10, (v) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].lv = v; }))]));
          } else if (st.do === "log") {
            valWidgets.push(el("input", { type: "text", class: "qc-search", style: "width:120px", placeholder: "紀錄文字", value: st.text || "", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].text = e.target.value; }) }));
          } else if (st.do === "macro") {
            valWidgets.push(el("input", { type: "text", class: "qc-search", style: "width:110px", placeholder: "目標巨集名", value: st.name || "", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].steps[sIdx].name = e.target.value; }) }));
          }

          return el("div", { class: "qc-picker-item", style: "flex-wrap:wrap" }, [
            makeSelect(M.MACRO_STEP_DEFS.map((x) => [x.do, x.label]), st.do, (nextDo) => updateDraft((cfg) => {
              const defaults = {
                wait: { do: "wait", sec: 3 },
                profile: { do: "profile", name: profNames[0] || "01" },
                map: { do: "map", mapId: d.lockMap || "gl_knt02" },
                town: { do: "town", storage: true },
                item: { do: "item", itemId: 601 },
                equip: { do: "equip", itemId: 1201 },
                unequip: { do: "unequip", slot: "weapon" },
                skill: { do: "skill", skill: "AL_BLESSING", lv: 10 },
                log: { do: "log", text: "巨集觸發" },
                macro: { do: "macro", name: "" },
              };
              cfg.macros[idx].steps[sIdx] = defaults[nextDo] || { do: nextDo };
            }, true)),
            ...valWidgets,
            el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.macros[idx].steps.splice(sIdx, 1); }, true) }, ["×"]),
          ]);
        }));

        const det = el("details", { class: "qc-details", style: "width:100%", open: Boolean(qstate.openDetails[detKey]) }, [
          el("summary", { onClick: () => { qstate.openDetails[detKey] = !det.open; } }, [`編輯步驟 (${steps.length}) 與觸發條件`, el("span", { style: "font-size:11px;color:var(--dim)" }, ["展開 ▾"])]),
          el("div", { class: "qc-details-body" }, [
            el("div", { class: "qc-row" }, [
              el("input", { type: "text", class: "qc-search", style: "flex:1", value: mc.name || "", placeholder: "巨集名稱", onChange: (e) => updateDraft((cfg) => { cfg.macros[idx].name = e.target.value.trim() || `巨集 ${idx + 1}`; }) }),
              el("span", { class: "qc-num-unit" }, ["冷卻", makeNumInput(mc.cooldownSec || 10, 5, 86400, (v) => updateDraft((cfg) => { cfg.macros[idx].cooldownSec = v; })), "秒"]),
            ]),
            makeCheckboxRow("每次開始掛機僅觸發一次（once）", Boolean(mc.once), (v) => updateDraft((cfg) => {
              if (v) cfg.macros[idx].once = true; else delete cfg.macros[idx].once;
            })),
            el("strong", { style: "font-size:11.5px" }, ["執行步驟"]),
            stepList,
            el("button", {
              class: "btn tiny",
              type: "button",
              disabled: steps.length >= 10,
              onClick: () => updateDraft((cfg) => {
                if (!Array.isArray(cfg.macros[idx].steps)) cfg.macros[idx].steps = [];
                cfg.macros[idx].steps.push({ do: "wait", sec: 3 });
              }, true),
            }, ["+ 新增步驟"]),
            el("strong", { style: "font-size:11.5px;margin-top:2px" }, ["觸發條件（cond）"]),
            buildCondEditor(ctx, mc.cond, (nextCond) => updateDraft((cfg) => {
              if (nextCond) cfg.macros[idx].cond = nextCond; else delete cfg.macros[idx].cond;
            }), true),
          ]),
        ]);

        macroCard.append(el("div", { class: `qc-rule-row${enabled ? "" : " is-off"}` }, [
          el("div", { class: "qc-rule-head" }, [
            el("span", { class: "qc-row-wrap", style: "flex:1;min-width:0" }, [
              el("input", {
                type: "checkbox",
                checked: enabled,
                onChange: (e) => updateDraft((cfg) => {
                  if (e.target.checked) delete cfg.macros[idx].enabled; else cfg.macros[idx].enabled = false;
                }, true),
              }),
              el("span", { class: "qc-rule-name" }, [mc.name || `巨集 ${idx + 1}`]),
              el("span", { class: "qc-pill-tag" }, [`${steps.length}步`]),
            ]),
            el("span", { class: "qc-row-wrap" }, [
              el("button", { class: "btn tiny", type: "button", disabled: idx === 0, onClick: () => updateDraft((cfg) => { cfg.macros = M.moveItem(cfg.macros, idx, idx - 1); }, true) }, ["↑"]),
              el("button", { class: "btn tiny", type: "button", disabled: idx === d.macros.length - 1, onClick: () => updateDraft((cfg) => { cfg.macros = M.moveItem(cfg.macros, idx, idx + 1); }, true) }, ["↓"]),
              el("button", { class: "qc-chip-x", type: "button", onClick: () => updateDraft((cfg) => { cfg.macros.splice(idx, 1); }, true) }, ["×"]),
            ]),
          ]),
          det,
        ]));
      });
    }

    return [profCard, psCard, macroCard];
  }

  root.QuickConfigPanels = {
    buildCondEditor,
    buildSkillsAndEquipTab,
    buildPartyPetStatsTab,
    buildMacrosAndProfilesTab,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
