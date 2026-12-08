(() => {
  "use strict";

  const {
    STAGE_CHANNEL, accountKey, assetUrl, clone, clock, currentAccount, authenticate, signInDemo, signOut,
    eventTypes, getDuration, getRole, html: h, importAsset, keywordTerms, loadData, makeId, newCue, newInteraction,
    newRule, newSegment, getRoleRecord, roleReferenceId, roleVideos, programVideoIds,
    saveData, segmentLabels, speak, connectStage, triggerUsesCount, voices,
  } = globalThis.PersonaFlowMvp;
  const { StageSurface } = globalThis.PersonaFlowMvp;
  const { Rehearsal } = globalThis.PersonaFlowMvp;
  const { btn, directorView, libraryView, pill, programEditor, programsList, refreshTimeline, roleEditor, roleHistory, rolesList, ruleEditor } = globalThis.PersonaFlowMvp;

  const view = document.querySelector("#view");
  const modal = document.querySelector("#modal");
  const toast = document.querySelector("#toast");
  const account = currentAccount();
  const accountId = account?.demo ? undefined : account?.id;
  let channelName;
  if (account) {
    const channelKey = accountKey(STAGE_CHANNEL + "-workbench", accountId);
    channelName = STAGE_CHANNEL + "-" + makeId();
    try {
      channelName = sessionStorage.getItem(channelKey) || channelName;
      sessionStorage.setItem(channelKey, channelName);
    } catch {}
  }
  let data = account ? loadData(accountId) : null;
  let route = [];
  let draft;
  let dirty = false;
  let segmentIndex = 0;
  let selectedTarget = 0;
  let programTab = "timeline";
  let selectedMenuId = "";
  let editingRule;
  let draggedSegment;
  let libraryRoleId;
  let libraryUpload = false;
  let historyRecord;
  let appearanceUpload;
  const pendingLooks = new Map();
  let testViewer = 0;
  let filter = "all";
  let toastTimer;
  let surface;
  let popup;
  let modalMode = "";

  const runtime = account ? new Rehearsal(
    () => {
      publishStage();
      if (route[0] === "director") drawDirector();
      if (modalMode === "preflight") showPreflight();
    },
    task => {
      if (task.speech) sendStage({ from: "workbench", type: "speak", text: task.speech, voice: runtime.session.role.voice });
    },
    accountId
  ) : null;

  function notice(message) {
    const alert = modal.open && modal.querySelector(".modal-error");
    if (alert) {
      alert.textContent = message;
      alert.hidden = false;
      return;
    }
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
  }

  function commit(next) {
    saveData(next, accountId);
    data = next;
  }

  function parseRoute() {
    try { return (location.hash.slice(1) || "programs").split("/").map(decodeURIComponent); }
    catch { return ["programs"]; }
  }

  function go(hash) {
    location.hash = hash;
  }

  function title(label, section, actions = "") {
    document.querySelector("#breadcrumbs").innerHTML =
      `<a href="#${section}">${{ roles: "角色", programs: "节目", library: "素材库" }[section]}</a>${label ? `<span>›</span><strong>${h(label)}</strong>` : ""}`;
    document.querySelector("#top-actions").innerHTML = `${pill("MVP 演示")}${actions}`;
    document.querySelectorAll("[data-nav]").forEach(link => {
      if (link.dataset.nav === section) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
  }

  async function hydrateImages(container) {
    for (const image of container.querySelectorAll("img[data-asset]")) {
      const asset = data.assets.find(item => item.id === image.dataset.asset);
      try {
        const src = await assetUrl(asset);
        if (image.isConnected && src) image.src = src;
      } catch {
        if (image.isConnected) image.alt = "素材不可用";
      }
    }
  }

  function navigate() {
    if (!account) {
      if (route[0] !== "login") {
        route = ["login"];
        view.classList.add("signed-out");
        view.innerHTML = `<section class="panel sign-in-panel" aria-labelledby="sign-in-title">
          <h1 id="sign-in-title">登录 PersonaFlow</h1>
          <p class="muted">登录后查看该账号的角色与节目。</p>
          <div class="buttons">
            ${btn("登录", "login", { cls: "primary" })}${btn("注册", "register")}
            ${btn("使用演示账号", "demo-login", { cls: "ghost" })}
          </div>
        </section>`;
      }
      return;
    }
    const next = parseRoute();
    if (dirty && !window.confirm("有未保存的修改，离开并放弃修改？")) {
      history.replaceState(null, "", `#${route.map(encodeURIComponent).join("/")}`);
      return;
    }
    dirty = false;
    closeModal();
    surface?.show();
    route = next;
    surface = null;
    draft = undefined;
    segmentIndex = 0;
    programTab = "timeline";
    selectedTarget = runtime.session?.index ?? 0;
    filter = "all";
    const [page, id] = route;
    if (page === "library") {
      libraryRoleId = id === "unassigned" ? "" : data.roles.find(item => item.id === id)?.id ?? data.roles[0]?.id ?? "";
    }
    if (page === "role") {
      const record = data.roles.find(item => item.id === id);
      if (!record && id !== "new") return go("#roles");
      const saved = record?.versions.at(-1);
      draft = {
        name: saved?.name ?? "", persona: saved?.persona ?? "", voice: saved?.voice ?? "",
        referenceId: roleReferenceId(saved),
        customVoiceId: saved?.customVoiceId ?? "",
        recordId: record?.id,
        trialSpeech: "今天过得怎么样？", trialAction: "保持坐姿，抬右手到肩旁，轻摆两下，再放回桌面。",
      };
    }
    if (page === "program") {
      const program = data.programs.find(item => item.id === id);
      if (!program && id !== "new") return go("#programs");
      draft = program ? clone(program) : { name: "", version: 0, roleVersionId: "", segments: [], interaction: newInteraction(), menus: [] };
      selectedMenuId = draft.menus[0]?.id ?? "";
    }
    if (page === "director" && !data.programs.some(item => item.id === id)) return go("#programs");
    render();
  }

  function render() {
    const [page, id] = route;
    switch (page) {
      case "library":
        title("", "library");
        view.innerHTML = libraryView(data, libraryRoleId);
        document.querySelector('[data-action="library-upload"]').disabled ||= libraryUpload;
        break;
      case "roles":
        title("", "roles", '<a class="button primary" href="#role/new">新建角色</a>');
        view.innerHTML = rolesList(data);
        break;
      case "role":
        title(draft.recordId ? draft.name : "新建角色", "roles",
          `<a class="button" href="#roles">返回角色列表</a>${btn("保存角色", "save-role", { cls: "primary", disabled: draft.uploading })}`);
        view.innerHTML = roleEditor(draft, data.assets);
        break;
      case "program":
        title(draft.name || "新建节目", "programs",
          `${btn("保存节目", "save-program")}${btn("进入彩排", "rehearse-program", { cls: "primary" })}`);
        view.innerHTML = programEditor(draft, segmentIndex, data, programTab, selectedMenuId);
        break;
      case "director": {
        const program = data.programs.find(item => item.id === id);
        title("导播台", "programs", `<a class="button" href="#program/${h(id)}">节目编排</a>`);
        view.innerHTML = directorView(program);
        surface = new StageSurface(document.querySelector("#director-stage"),
          visit => runtime.clipFinished(visit), visit => runtime.mediaError(visit));
        drawDirector();
        break;
      }
      default:
        title("", "programs", '<a class="button primary" href="#program/new">新建节目</a>');
        view.innerHTML = programsList(data, runtime.session);
    }
    hydrateImages(view);
  }

  function readInput(event) {
    const el = event.target;
    if (!draft) return;
    if (el.dataset.role) {
      draft[el.dataset.role] = el.value;
      if (!["trialSpeech", "trialAction"].includes(el.dataset.role)) dirty = true;
    } else if (el.dataset.program) {
      if (el.dataset.program === "roleVersionId") return;
      draft[el.dataset.program] = el.value;
      dirty = true;
    } else if (el.dataset.interaction) {
      draft.interaction[el.dataset.interaction] = el.value;
      dirty = true;
    } else if (el.dataset.menu) {
      draft.menus.find(menu => menu.id === selectedMenuId)[el.dataset.menu] = el.type === "checkbox" ? el.checked : el.value;
      dirty = true;
    } else if (el.dataset.segment || el.dataset.cue !== undefined) {
      const segment = draft.segments[segmentIndex];
      if (el.dataset.segment) segment[el.dataset.segment] = el.type === "checkbox" ? el.checked : el.value;
      if (el.dataset.cue !== undefined) segment.cues[Number(el.dataset.cue)][el.dataset.part] = el.value;
      dirty = true;
      if (!el.dataset.part) refreshTimeline(document.querySelector("#timeline"), draft, segmentIndex, roleVideos(data, draft.roleVersionId));
    }
  }
  view.addEventListener("input", readInput);
  view.addEventListener("change", event => {
    if (event.target.id === "image-file" && event.target.files[0]) setRoleAsset(event.target.files[0], "image");
    if (event.target.id === "voice-file" && event.target.files[0]) setRoleAsset(event.target.files[0], "audio");
    if (event.target.id === "library-role") go(`#library/${encodeURIComponent(event.target.value || "unassigned")}`);
    if (event.target.id === "library-video" && event.target.files[0]) addLibraryVideo(event.target.files[0]);
    if (event.target.id === "director-appearance") updateAppearance(directorAppearance(), event.target.value);
    if (event.target.id === "director-appearance-file") uploadAppearance(event.target.files[0], directorAppearance());
    if (event.target.id === "program-role") changeProgramRole(event.target);
    if (["scriptMode", "globalInteraction", "menuEnabled"].includes(event.target.dataset.segment)) {
      const segment = draft.segments[segmentIndex];
      if (event.target.dataset.segment === "scriptMode" && segment.scriptMode === "fixed" && !segment.cues.length) segment.cues.push(newCue());
      if (segment.menuEnabled && !segment.menuId && draft.menus.length === 1) segment.menuId = draft.menus[0].id;
      render();
    }
    if (event.target.id === "menu-selector") {
      selectedMenuId = event.target.value;
      render();
    }
    if (event.target.id === "test-type") {
      const type = event.target.value;
      document.getElementById("comment").closest(".field").hidden = type !== "comment";
      for (const eventType of ["gift", "entry", "like"]) {
        const fields = document.getElementById(`test-${eventType}-field`);
        fields.hidden = eventType !== type;
        for (const field of fields.querySelectorAll("input")) field.disabled = fields.hidden;
      }
    }
  });

  function changeProgramRole(select) {
    const clips = new Set(roleVideos(data, select.value).map(asset => asset.id));
    const bindings = [...draft.segments, ...draft.menus.flatMap(menu => menu.rules)]
      .filter(item => item.assetId && !clips.has(item.assetId));
    if (bindings.length && !window.confirm("切换角色后将清除该角色不可用的视频绑定。继续切换？")) {
      select.value = draft.roleVersionId;
      return;
    }
    for (const item of bindings) {
      item.assetId = "";
      if (item.mode === "clip" || (item.mode === "fixed" && !item.speech && !item.action)) item.enabled = false;
    }
    draft.roleVersionId = select.value;
    dirty = true;
    render();
  }

  function resetDrag() {
    for (const row of view.querySelectorAll(".drop-before, .drop-after, .dragging")) {
      row.classList.remove("drop-before", "drop-after", "dragging");
    }
  }

  view.addEventListener("dragstart", event => {
    const row = event.target.closest('#timeline [draggable="true"]');
    if (!row) return;
    draggedSegment = draft.segments[Number(row.dataset.id)];
    row.classList.add("dragging");
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", draggedSegment.id);
  });
  view.addEventListener("dragover", event => {
    const row = event.target.closest('#timeline [draggable="true"]');
    if (!row || !draggedSegment) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    resetDrag();
    const rect = row.getBoundingClientRect();
    row.classList.add(event.clientY < rect.top + rect.height / 2 ? "drop-before" : "drop-after");
  });
  view.addEventListener("drop", event => {
    const row = event.target.closest('#timeline [draggable="true"]');
    if (!row || !draggedSegment) return;
    event.preventDefault();
    const selected = draft.segments[segmentIndex];
    const from = draft.segments.indexOf(draggedSegment);
    const rect = row.getBoundingClientRect();
    const to = Number(row.dataset.id) + Number(event.clientY >= rect.top + rect.height / 2);
    draggedSegment = undefined;
    resetDrag();
    if (from < 0 || from === to || from + 1 === to) return;
    const [item] = draft.segments.splice(from, 1);
    draft.segments.splice(to - Number(from < to), 0, item);
    segmentIndex = draft.segments.indexOf(selected);
    dirty = true;
    render();
  });
  view.addEventListener("dragend", () => { draggedSegment = undefined; resetDrag(); });

  function validateCue(speech, action) {
    if (!speech.trim() && !action.trim()) throw new Error("请填写台词或动作");
    if (/[【\[]动作[:：]/u.test(speech)) throw new Error("请把动作描述移到动作栏");
    if (/[【\[]台词[:：]/u.test(action)) throw new Error("请把角色要说的话填到台词栏");
  }

  async function setRoleAsset(file, kind) {
    const editing = draft;
    if (editing.uploading) return;
    editing.uploading = true;
    render();
    try {
      const asset = await importAsset(file, kind);
      if (draft !== editing) return;
      commit({ ...data, assets: [...data.assets, asset] });
      window.speechSynthesis?.cancel();
      if (kind === "image") {
        editing.referenceId = asset.id;
      } else {
        editing.customVoiceId = asset.id;
        editing.voice = asset.id;
      }
      dirty = true;
    } catch (error) {
      if (draft === editing) notice(error.message);
    } finally {
      editing.uploading = false;
      if (draft === editing) render();
    }
  }

  async function addLibraryVideo(file) {
    const roleId = libraryRoleId;
    if (!roleId || libraryUpload) return;
    libraryUpload = true;
    render();
    try {
      const asset = await importAsset(file, "video");
      commit({ ...data, assets: [...data.assets, { ...asset, roleIds: [roleId] }] });
      notice("视频已加入角色素材库");
    } catch (error) { notice(error.message); }
    finally {
      libraryUpload = false;
      if (route[0] === "library") render();
    }
  }

  async function previewVideo(id) {
    const asset = data.assets.find(item => item.id === id && item.kind === "video");
    if (!asset) throw new Error("请先选择视频");
    const src = await assetUrl(asset);
    openModal(asset.name, `<video class="asset-preview" src="${h(src)}" controls autoplay playsinline></video>`);
  }

  async function libraryAction(action, id) {
    if (action === "library-upload") document.getElementById("library-video").click();
    if (action === "library-preview") await previewVideo(id);
    if (action === "assign-video") {
      openModal("选择所属角色", `<div class="stack">${data.roles.map(item =>
        btn(h(item.versions.at(-1).name), "apply-video-role", { id: item.id })).join("")}</div>`);
      modal.dataset.assignVideo = id;
    }
    if (action === "apply-video-role") {
      const asset = data.assets.find(item => item.id === modal.dataset.assignVideo);
      if (!asset || asset.roleIds?.length) return;
      commit({ ...data, assets: data.assets.map(item => item.id === asset.id ? { ...item, roleIds: [id] } : item) });
      closeModal();
      go(`#library/${encodeURIComponent(id)}`);
    }
    if (action === "remove-video") {
      const active = runtime.active ? runtime.session.program : null;
      if (data.programs.some(program => programVideoIds(program).has(id)) || (active && programVideoIds(active).has(id)))
        throw new Error("节目或活动场次正在使用这个视频，请先解除绑定");
      if (!window.confirm("从素材库移除这个视频？")) return;
      commit({ ...data, assets: data.assets.filter(item => item.id !== id) });
      render();
    }
  }

  function saveRole() {
    if (draft.recordId && !dirty) return notice("角色已保存");
    const { name, persona, voice, customVoiceId, referenceId } = draft;
    if (!name.trim()) throw new Error("请输入角色名称");
    if (!persona.trim()) throw new Error("请填写人设");
    if (!voices.some(item => item.id === voice) && !data.assets.some(item => item.id === voice && item.kind === "audio"))
      throw new Error("请选择音色");
    if (!data.assets.some(item => item.id === referenceId && item.kind === "image")) throw new Error("请上传一张直播参考图");
    const recordId = draft.recordId || makeId();
    const current = data.roles.find(record => record.id === recordId);
    const version = { id: makeId(), number: (current?.versions.length ?? 0) + 1, name: name.trim(),
      persona: persona.trim(), voice, customVoiceId, referenceId };
    const next = clone(data);
    if (current) next.roles.find(record => record.id === recordId).versions.push(version);
    else next.roles.unshift({ id: recordId, versions: [version] });
    commit(next);
    draft.recordId = recordId;
    dirty = false;
    history.replaceState(null, "", `#role/${encodeURIComponent(recordId)}`);
    route = ["role", recordId];
    render();
    notice(`已保存 · 版本 ${version.number}`);
  }

  function saveProgram() {
    if (draft.id && !dirty) {
      notice("节目已保存");
      return draft;
    }
    if (!draft.name.trim()) throw new Error("请输入节目名称");
    if (!getRole(data, draft.roleVersionId)) throw new Error("请选择可用的直播角色");
    const videos = roleVideos(data, draft.roleVersionId);
    if (!draft.segments.length) throw new Error("请添加至少一个段落");
    if (draft.menus.some(menu => !menu.name.trim())) throw new Error("请填写礼物节目单名称");
    for (const [index, segment] of draft.segments.entries()) {
      try {
        if (!segment.name.trim()) throw new Error("请输入段落名称");
        if (getDuration(segment, videos) === undefined) throw new Error(segment.type === "live" ? "请输入 00:01 至 60:00 的有效时长" : "请从当前角色的素材库选择视频");
        if (segment.type === "live") {
          if (segment.scriptMode === "topic") {
            if (!segment.topic.trim()) throw new Error("请填写本段主题描述");
          } else {
            if (!segment.cues.length) throw new Error("请添加至少一组台词或动作");
            for (const cue of segment.cues) validateCue(cue.speech, cue.action);
          }
          const menu = draft.menus.find(item => item.id === segment.menuId);
          if (segment.menuEnabled && !menu?.rules.length) throw new Error("请选择含有节目项的礼物节目单");
        }
      } catch (error) {
        segmentIndex = index;
        programTab = "timeline";
        render();
        throw error;
      }
    }
    const saved = { ...clone(draft), id: draft.id || makeId(), name: draft.name.trim(), version: draft.version + 1 };
    for (const segment of saved.segments) if (segment.type === "live") {
      if (segment.scriptMode === "topic") segment.cues = [];
      else segment.topic = "";
    }
    const next = { ...data, programs: data.programs.some(program => program.id === saved.id)
      ? data.programs.map(program => program.id === saved.id ? saved : program) : [saved, ...data.programs] };
    commit(next);
    draft = clone(saved);
    dirty = false;
    history.replaceState(null, "", `#program/${encodeURIComponent(saved.id)}`);
    route = ["program", saved.id];
    render();
    notice(`节目已保存 · 版本 ${saved.version}`);
    return saved;
  }

  function openModal(titleText, body, footer = "", mode = "") {
    modalMode = mode;
    modal.classList.toggle("wide-dialog", ["persona", "role-history"].includes(mode));
    modal.innerHTML = `<div class="panel-header between"><h2>${h(titleText)}</h2>${btn("关闭", "close-modal", { cls: "ghost small" })}</div>
      <div class="modal-body">${body}<p class="error modal-error" role="alert" hidden></p></div>
      ${footer ? `<div class="buttons dialog-footer">${footer}</div>` : ""}`;
    if (!modal.open) modal.showModal();
  }

  function closeModal() {
    modalMode = "";
    if (modal.open) modal.close();
    modal.replaceChildren();
  }
  modal.addEventListener("close", () => {
    if (!modal.open) closeModal();
  });

  function showHistory(record, id) {
    historyRecord = record;
    const version = record.versions.find(item => item.id === id) ?? record.versions.at(-1);
    openModal("角色版本记录", roleHistory(record, version, data.assets), btn("关闭记录", "close-modal"), "role-history");
    hydrateImages(modal);
  }

  function showAccount(mode) {
    const register = mode === "register";
    openModal(register ? "注册演示账号" : "登录演示账号", `
      <form id="account-form" data-mode="${mode}">
        <p class="hint spaced">账号和角色保存在本浏览器。请使用演示密码。</p>
        <div class="field"><label class="field-label" for="account-name">用户名</label>
          <input id="account-name" autocomplete="username" minlength="2" maxlength="30" required></div>
        <div class="field"><label class="field-label" for="account-password">演示密码</label>
          <input id="account-password" type="password" autocomplete="${register ? "new-password" : "current-password"}" minlength="8" maxlength="72" required></div>
        <p class="error spaced" id="account-error" role="alert"></p>
        <button type="submit" class="primary">${register ? "注册并登录" : "登录"}</button>
      </form>`, btn(register ? "使用已有账号" : "注册新账号", register ? "login" : "register"), "account");
  }

  function switchAccount(destination = "#programs") {
    dirty = false;
    popup?.close();
    history.replaceState(null, "", location.pathname + location.search + destination);
    location.reload();
  }

  function verifyAccountSwitch() {
    if (runtime?.active) throw new Error("请先结束当前场次，再切换账号");
    return !dirty || window.confirm("有未保存的修改，切换账号并放弃修改？");
  }

  function showRule(list, index, scope) {
    const rule = list[index] ?? newRule(scope === "menu" ? "gift" : "comment", scope === "menu" ? "fixed" : "model");
    editingRule = { list, index, rule, scope };
    openModal(scope === "menu" ? "编辑节目项" : "编辑互动触发", ruleEditor(rule, scope, roleVideos(data, draft.roleVersionId)),
      btn("取消", "close-modal") + btn("应用规则", "apply-rule", { cls: "primary" }), "rule");
    refreshRuleFields();
  }

  function refreshRuleFields() {
    const type = document.getElementById("rule-type").value;
    const mode = document.getElementById("rule-mode")?.value ?? "fixed";
    const menu = editingRule.scope === "menu";
    document.getElementById("rule-match-field").hidden = !["gift", "comment"].includes(type);
    document.getElementById("rule-match-label").textContent = type === "gift" ? "指定礼物（留空匹配全部）" :
      (menu ? "关键词（必填）" : "指定关键词（留空匹配全部）");
    document.getElementById("rule-match").placeholder = type === "comment" ? "多个关键词用顿号分隔，包含任一个即可" : "";
    document.getElementById("rule-threshold-field").hidden = !triggerUsesCount(type);
    if (!menu) {
      document.getElementById("rule-diamonds-field").hidden = type !== "gift";
      document.getElementById("rule-level-field").hidden = type !== "entry";
    }
    for (const option of ["model", "fixed"]) document.getElementById(`rule-${option}-fields`).hidden = option !== mode;
  }

  function optionalInteger(id, label) {
    const input = document.getElementById(id);
    const value = input.value;
    if (!input.validity.badInput && !value) return undefined;
    const number = Number(value);
    if (input.validity.badInput || !Number.isSafeInteger(number) || number < 0) throw new Error(`${label}须为非负整数`);
    return number;
  }

  function applyRule() {
    const { list, index, rule, scope } = editingRule;
    const value = id => document.getElementById(`rule-${id}`)?.value.trim() ?? "";
    const type = value("type");
    const mode = scope === "menu" ? "fixed" : value("mode");
    const match = value("match");
    const threshold = Number(value("threshold"));
    const cooldown = Number(value("cooldown"));
    if (triggerUsesCount(type) && (!Number.isInteger(threshold) || threshold < 1 || threshold > 100000))
      throw new Error("门槛须为 1～100000 的整数");
    if (!value("cooldown") || !Number.isInteger(cooldown) || cooldown < 0 || cooldown > 3600) throw new Error("间隔须为 0～3600 秒的整数");
    if (scope === "menu" && type === "comment" && !keywordTerms(match).length) throw new Error("请输入评论或弹幕的触发关键词");
    if (mode === "fixed" && (value("speech") || value("action") || !value("asset"))) validateCue(value("speech"), value("action"));
    const saved = { ...rule, type, mode, title: value("title"), enabled: document.getElementById("rule-enabled").checked,
      match: ["gift", "comment"].includes(type) ? match : "", cooldown,
      instruction: value("instruction"), speech: value("speech"), action: value("action"), assetId: value("asset") };
    if (triggerUsesCount(type)) saved.threshold = threshold;
    else delete saved.threshold;
    delete saved.minGiftDiamonds;
    delete saved.entryLevelAbove;
    if (scope === "global" && type === "gift") {
      const diamonds = optionalInteger("rule-diamonds", "礼物价值门槛");
      if (diamonds !== undefined) saved.minGiftDiamonds = diamonds;
    }
    if (scope === "global" && type === "entry") {
      const level = optionalInteger("rule-level", "进场等级门槛");
      if (level !== undefined) saved.entryLevelAbove = level;
    }
    list.splice(index, index < list.length ? 1 : 0, saved);
    dirty = true;
    closeModal();
    render();
  }

  function interactionPresets(versionId, programId) {
    const role = data.roles.find(item => item.versions.some(version => version.id === versionId));
    const history = (data.interactionHistory ?? []).filter(item => item.roleId === role?.id);
    const previous = data.programs.filter(program => program.id !== programId &&
      role?.versions.some(version => version.id === program.roleVersionId));
    return { role, history, previous };
  }

  function historyLabel(item) {
    return item.usedAt ? `${item.name} · ${new Date(item.usedAt).toLocaleString("zh-CN", {
      month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
    })}` : item.name;
  }

  function showInteractionPresets() {
    const { role, history, previous } = interactionPresets(draft.roleVersionId, draft.id);
    openModal("复用互动规则", `<div class="stack">
      ${btn("使用内置默认", "apply-interaction-preset", { id: "default" })}
      <p class="hint">${role ? `同一角色 · ${h(role.versions.at(-1).name)}` : "选择直播角色后可查看该角色以往节目的规则。"} </p>
      ${history.map(item => btn(`${h(historyLabel(item))} · 已使用`, "apply-interaction-preset", { id: item.id })).join("")}
      ${previous.map(program => btn(`${h(program.name)} · ${program.interaction.rules.length} 条规则`, "apply-interaction-preset", { id: program.id })).join("")
        || (role && !history.length ? '<p class="hint">该角色暂无可复用记录。</p>' : "")}
    </div>`, btn("取消", "close-modal"));
  }

  function interactionPreset(id) {
    if (id === "default") return newInteraction();
    return (data.interactionHistory ?? []).find(item => item.id === id)?.interaction ??
      data.programs.find(program => program.id === id)?.interaction;
  }

  function rememberInteraction(s) {
    if (s.mode !== "formal") return;
    const { role } = interactionPresets(s.role.id, s.program.id);
    if (!role) return;
    const history = data.interactionHistory ?? [];
    const interaction = clone(s.program.interaction);
    const ruleContent = policy => JSON.stringify(policy, (key, value) => key === "id" ? undefined : value);
    const content = ruleContent(interaction);
    const equivalent = history.find(item => item.roleId === role.id && ruleContent(item.interaction) === content);
    const recent = { id: equivalent?.id ?? makeId(), roleId: role.id, name: s.program.name, usedAt: Date.now(), interaction };
    commit({ ...data, interactionHistory: [recent, ...history.filter(item => item !== equivalent)].slice(0, 50) });
  }

  function swap(items, from, delta) {
    const to = from + delta;
    if (to < 0 || to >= items.length) return from;
    [items[from], items[to]] = [items[to], items[from]];
    return to;
  }

  function stageSnapshot() {
    const s = runtime.session;
    if (!s || s.phase === "ended") return {};
    const segment = runtime.segment;
    const playingVideo = ["running", "awaiting_stop"].includes(s.phase) && segment?.type !== "live";
    const menu = s.phase === "running" && !playingVideo ? runtime.menu : null;
    const menuItems = menu?.rules.filter(rule => rule.enabled).map(rule => ({
      label: rule.type === "comment" ? `评论含「${rule.match}」` :
        `${rule.match || eventTypes[rule.type]}${triggerUsesCount(rule.type) && rule.threshold > 1 ? ` × ${rule.threshold}` : ""}`,
      title: rule.title || data.assets.find(asset => asset.id === rule.assetId)?.name || "才艺互动",
    }));
    if (s.task?.assetId) return { type: "video", asset: data.assets.find(asset => asset.id === s.task.assetId),
      visit: s.task.id, elapsed: (Date.now() - s.task.startedAt) / 1000, menuItems };
    return {
      type: playingVideo ? segment.type : "live",
      asset: data.assets.find(asset => asset.id === (playingVideo ? segment.assetId : s.appearanceId)),
      visit: s.visit,
      elapsed: runtime.elapsed,
      finished: s.clipEnded,
      text: s.task?.speech,
      menuItems,
    };
  }

  function publishStage() {
    const snapshot = stageSnapshot();
    sendStage({ from: "workbench", type: "source", snapshot });
  }

  const sendStage = account ? connectStage(channelName, () => popup, message => {
    if (message?.from !== "stage") return;
    if (message.type === "ready") {
      runtime.check("source", true);
      publishStage();
    }
    if (message.type === "closed") {
      runtime.check("source", false);
      if (runtime.session?.phase === "running") runtime.setAdvance(false);
    }
    if (message.type === "ended") runtime.clipFinished(message.visit);
    if (message.type === "error") runtime.mediaError(message.visit);
  }) : null;

  function openStage() {
    if (popup && !popup.closed) {
      popup.focus();
      publishStage();
      return;
    }
    const url = new URL("stage.html", location.href);
    url.searchParams.set("channel", channelName);
    url.hash = "";
    popup = window.open(url, channelName, "popup,width=405,height=720");
    if (!popup) notice("请允许弹出窗口后重试");
  }

  const setContent = (id, value) => { document.getElementById(id).innerHTML = value; };

  function directorAppearance() {
    const program = data.programs.find(item => item.id === route[1]);
    if (!program) return null;
    const session = runtime.session;
    if (session?.program.id === program.id && runtime.active) return session.phase === "ready" ? session : null;
    const role = getRole(data, program.roleVersionId);
    if (!role) return null;
    const pending = pendingLooks.get(program.id);
    return { program, role, appearanceId: pending?.version === role.id ? pending.assetId : roleReferenceId(role) };
  }

  function appearanceBusy(programId) {
    return appearanceUpload?.program.id === programId;
  }

  function showAppearance(s, inDirector = false) {
    const record = getRoleRecord(data, s.role.id);
    const defaultReference = roleReferenceId(s.role);
    const previousLooks = new Set(record?.versions.map(roleReferenceId));
    const history = data.assets.filter(asset => asset.id !== defaultReference &&
      (previousLooks.has(asset.id) || (record && asset.roleAppearance === record.id)));
    const asset = data.assets.find(item => item.id === s.appearanceId);
    const isUploading = appearanceBusy(s.program.id);
    const selectId = inDirector ? "director-appearance" : "session-appearance";
    const fileId = inDirector ? "director-appearance-file" : "appearance-file";
    return `<section class="check-section">
      <h3>本场形象</h3>
      <div class="appearance-choice">
        ${asset ? `<img data-asset="${h(asset.id)}" alt="当前场次形象">` : ""}
        <div class="stack"><label class="field-label" for="${selectId}">形象来源</label>
        <select id="${selectId}"${isUploading ? " disabled" : ""}>
          <option value="${h(defaultReference)}">角色默认参考图</option>
          ${history.slice().reverse().map(item => `<option value="${h(item.id)}"${s.appearanceId === item.id ? " selected" : ""}>${h(item.name)}</option>`).join("")}
        </select>
        <div class="buttons">${btn(isUploading ? "正在读取图片…" : "上传本场妆造", "pick-appearance", { id: fileId, cls: "small", disabled: isUploading })}</div>
        <input id="${fileId}" type="file" accept="image/jpeg,image/png" hidden>
        <p class="hint">9:16 JPG / PNG · 应用于当前场次，并留存到该角色的妆造记录。</p></div>
      </div>
    </section>`;
  }

  function showSessionInteraction(s) {
    const { history, previous } = interactionPresets(s.role.id, s.program.id);
    const option = (id, name) => `<option value="${h(id)}"${id === s.interactionSource ? " selected" : ""}>${h(name)}</option>`;
    return `<div class="check-section">
      <label class="field-label" for="session-interaction">本场互动规则</label>
      <select id="session-interaction">
        ${option("program", "沿用节目配置")}${option("default", "使用内置默认")}
        ${history.length ? `<optgroup label="该角色用过的规则">${history.map(item => option(item.id, historyLabel(item))).join("")}</optgroup>` : ""}
        ${previous.length ? `<optgroup label="该角色已保存的节目">${previous.map(item => option(item.id, item.name)).join("")}</optgroup>` : ""}
      </select>
      <p class="hint">节目单仍按各段落的挂载执行。</p>
    </div>`;
  }

  function updateAppearance(s, assetId) {
    if (!s || !assetId) return;
    if (s.id) {
      if (runtime.session === s) runtime.setAppearance(assetId);
    } else {
      pendingLooks.set(s.program.id, { version: s.role.id, assetId });
      if (route[0] === "director") drawDirector();
    }
  }

  async function uploadAppearance(file, s) {
    if (!file || !s || appearanceUpload) return;
    appearanceUpload = s;
    if (modalMode === "preflight") showPreflight();
    drawDirector();
    let failure;
    try {
      const asset = await importAsset(file, "image");
      asset.roleAppearance = getRoleRecord(data, s.role.id).id;
      commit({ ...data, assets: [...data.assets, asset] });
      updateAppearance(s, asset.id);
    } catch (error) { failure = error.message; }
    finally {
      appearanceUpload = undefined;
      if (modalMode === "preflight") showPreflight();
      if (route[0] === "director") drawDirector();
    }
    if (failure) notice(failure);
  }

  const canStart = () => runtime.canStart && !appearanceBusy(runtime.session.program.id);

  function showPreflight() {
    if (!runtime.active) return;
    const s = runtime.session;
    const { checks } = s;
    const row = (label, control) => `<div class="between check-row"><span>${label}</span>${control}</div>`;
    const confirm = (id, label, disabled = false) =>
      btn(checks[id] ? "已确认 · 撤销" : label, "toggle-check", { id, cls: "small", disabled });
    const local = row("节目与素材", pill("形象与节目已锁定", "good")) +
      row("节目窗口 · 9:16", checks.source ? pill("已就绪", "good") : btn("打开节目窗口", "open-stage", { cls: "small" }));
    const setup = s.phase === "ready" ? showAppearance(s) + showSessionInteraction(s) : "";
    if (s.mode === "rehearsal") {
      openModal("播前检查", setup + local, btn("关闭检查", "close-modal"), "preflight");
      hydrateImages(modal);
      return;
    }

    const capture = row("直播伴侣采集预览", confirm("audio", "确认预览有画有声", !checks.source));
    const online = checks.live
      ? row("抖音观众端画面与声音", confirm("audience", "确认观众端音画", !checks.source || !checks.audio)) +
        row("本场直播互动接收", runtime.needsInteraction
          ? confirm("interaction", "确认互动接收") : pill("本场未启用互动"))
      : row("观众端音画与本场互动", pill("待直播伴侣开播", "pending"));
    const liveButton = s.phase === "ready" ? btn(checks.live ? "撤销开播确认" : "模拟已在伴侣开播", "toggle-check",
      { id: "live", cls: "small", disabled: !checks.live && (!runtime.canMarkLive || appearanceBusy(s.program.id)) }) : "";
    openModal("正式场次准备", `
      <p class="hint">演示中，开播和核验由按钮模拟。</p>
      ${setup}
      <section class="check-section">
        <h3>播前检查</h3>
        ${local}${capture}
        <p class="hint">在直播伴侣预览节目窗口和声音。采集就绪后，在直播伴侣开播，保持节目窗口的预备画面。</p>
      </section>
      <section class="check-section">
        <div class="between"><h3>开播后核验</h3>${liveButton}</div>
        ${online}
        ${checks.live ? '<p class="hint">进入本场抖音直播间核对音画，并验证启用的互动事件能进入导播台。</p>' : ""}
      </section>`,
      btn("关闭检查", "close-modal") +
        (s.phase === "ready" ? btn("开始节目", "start", { cls: "primary", disabled: !canStart() }) : ""), "preflight");
    hydrateImages(modal);
  }

  function drawProgress() {
    const s = runtime.session;
    if (!s || s.program.id !== route[1] || !document.getElementById("elapsed")) return;
    const segment = runtime.segment;
    document.getElementById("elapsed").textContent = clock(runtime.elapsed);
    document.getElementById("limit-note").hidden = !(s.phase === "running" && s.automatic && segment.type === "live" &&
      runtime.atLimit && s.cursor < runtime.cues.length);
    document.getElementById("overtime").textContent = `超计划 ${clock(runtime.elapsed - segment.seconds)}`;
    document.getElementById("progress-bar").style.width = `${Math.min(runtime.elapsed / (segment.seconds || 1), 1) * 100}%`;
  }

  function drawEvents() {
    const s = runtime.session;
    const events = s.events.filter(event => filter === "all" || event.type === filter);
    setContent("events", events.map(event => {
      const label = {
        gift: `送出 ${h(event.gift)} × ${h(event.quantity)}${event.unitDiamonds == null ? "" : ` · 单个 ${h(event.unitDiamonds)} 钻石`}`,
        like: event.totalLikes == null ? `点赞消息 × ${h(event.quantity)}` : `本场已累计点了 ${h(event.totalLikes)} 个赞`,
        follow: "关注直播间",
        entry: `进入直播间${event.viewerLevel == null ? "" : ` · 观众等级 ${h(event.viewerLevel)}`}`,
        comment: h(event.text),
      }[event.type];
      const eventTime = new Date(event.createdAt).toLocaleTimeString("zh-CN", { hour12: false });
      return `<article class="message">
        <div><small class="code-time">${h(eventTime)} </small><strong>${h(event.viewer)}</strong></div>
        <p>${label}</p>
      </article>`;
    }).join("") || '<p class="empty">暂无互动，可使用下方工具发送测试消息。</p>');
    document.querySelectorAll('[data-action="filter"]').forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.id === filter)));
  }

  function drawDirector() {
    if (!surface || !document.getElementById("session-summary")) return;
    const s = runtime.session;
    const current = s?.program.id === route[1] ? s : null;
    const setup = document.getElementById("director-setup");
    const appearance = directorAppearance();
    setup.innerHTML = appearance ? `<div class="panel panel-body spaced director-appearance">${showAppearance(appearance, true)}</div>` : "";
    hydrateImages(setup);
    if (!current) {
      setContent("session-summary", pill("待创建场次"));
      setContent("progress", '<p class="muted spaced">先设置本场形象，再选择彩排或正式场次。</p>');
      setContent("director-controls", btn("进入彩排", "prepare-rehearsal", { cls: "primary", disabled: appearanceBusy(route[1]) }) +
        btn("准备正式场次", "prepare-formal", { disabled: appearanceBusy(route[1]) }));
      setContent("preview-caption", "准备好场次后显示角色画面。");
      setContent("events", '<p class="empty">创建场次后可使用测试互动。</p>');
      surface.show();
      return;
    }

    const segment = runtime.segment;
    const phases = { ready: "准备中", running: "节目运行中", awaiting_stop: "待收播", ended: "已结束" };
    const running = s.phase === "running";
    const checkButton = btn(s.mode === "formal" && s.checks.live ? "开播后核验" : "播前检查", "preflight");
    const topActions = s.phase === "ended"
      ? `<a class="button" href="#program/${h(route[1])}">节目编排</a>`
      : checkButton + btn("打开节目窗口", "open-stage") + btn("结束场次", "end", { cls: "danger" });
    title("导播台", "programs", topActions);
    setContent("session-summary",
      pill(`角色 · ${s.role.name}`) + pill(s.mode === "formal" ? "模拟正式场次" : "本地彩排", "purple") +
      pill(phases[s.phase], running ? "good" : "") +
      (s.mode === "formal" && s.phase !== "ended" ? pill(s.checks.live ? "模拟已开播" : "待伴侣开播", s.checks.live ? "good" : "pending") : "") +
      pill(s.checks.source ? "窗口已连接" : "窗口待连接", s.checks.source ? "good" : "pending"));
    surface.show(stageSnapshot());
    setContent("source-badge", pill(s.task?.assetId ? "互动节目" : running ? segmentLabels[segment.type] : s.phase === "ended" ? "已关闭" : "待机"));
    setContent("preview-caption", s.task ?
      `<div class="stack">${s.task.speech ? `<small>台词　${h(s.task.speech)}</small>` : ""}${s.task.action ? `<small>动作　${h(s.task.action)}</small>` : ""}</div>` :
      `<small>${h(segment?.name || "等待节目")}${s.clipEnded && s.phase === "running" ? " · 已播完，等待切换" : ""}</small>`);
    setContent("advance-badge", pill(running ? (s.automatic ? "自动推进" : "手动推进") : phases[s.phase], running ? "good" : ""));
    setContent("progress", running ? `<h2>${h(segment.name)}</h2>
      <div class="between"><small class="code-time"><span id="elapsed">00:00</span> / ${clock(segment.seconds)}</small><small>实际 / 计划</small></div>
      <div class="time-track" aria-hidden="true"><i id="progress-bar"></i></div>
      <div id="limit-note" hidden>${pill("剧本继续演绎", "pending")} <small id="overtime" class="code-time"></small></div>
      ${segment.type === "live" && segment.scriptMode !== "topic" ? `<p class="hint">${Math.min(s.cursor, runtime.cues.length)} / ${runtime.cues.length} 条已完成</p>` : ""}
      ${s.topic ? `<p class="hint">当前话题 · ${h(s.topic)}</p>` : ""}
      ${s.attention ? `<p class="error">${h(s.attention)}</p>` : ""}
    ` : `<p class="muted spaced">${s.phase === "ready"
      ? (s.mode === "formal" ? "直播伴侣开播并完成核验后，开始节目。" : "节目窗口就绪后开始彩排。")
      : s.phase === "awaiting_stop" ? "时间轴已播完，可以结束场次。" : "本场已结束。"}</p>`);
    let controls = "";
    if (running) {
      controls = btn(s.automatic ? "暂停推进" : "恢复自动", "advance") +
        btn("下一段", "next", { disabled: s.index >= s.program.segments.length - 1 }) +
        (s.attention ? btn("重试本段", "retry-segment") : "");
    } else if (s.phase === "ready") {
      controls = btn("开始节目", "start", { cls: "primary", disabled: !canStart() }) + checkButton;
    } else if (s.phase === "awaiting_stop") {
      controls = btn("结束场次", "end", { cls: "danger" });
    } else {
      controls = btn("再次彩排", "prepare-rehearsal", { cls: "primary", disabled: appearanceBusy(route[1]) }) +
        btn("准备正式场次", "prepare-formal", { disabled: appearanceBusy(route[1]) });
    }
    setContent("director-controls", controls);
    setContent("run-segments", running ? s.program.segments.map((item, index) =>
      `<button type="button" class="segment-row run-row${index === selectedTarget ? " selected" : ""}"
        data-action="target" data-id="${index}" aria-pressed="${index === selectedTarget}">
        <strong>${h(item.name)}</strong>${pill(index === s.index ? "正在播" : index === s.index + 1 ? "下一段" : index < s.index ? "已过" : "待播", index === s.index ? "good" : "")}
      </button>`).join("") +
      btn("跳转到选中段落", "jump", { disabled: s.index === selectedTarget }) : "");
    document.querySelector("#test-event").hidden = s.phase === "ended";
    const enabled = runtime.interactionEnabled();
    const accepts = enabled && runtime.canRespond();
    setContent("response-control", enabled && running ? btn(s.autoReplies ? "暂停自主回应" : "恢复自主回应",
      "auto-response", { cls: "small", disabled: !accepts }) : "");
    drawEvents();
    drawProgress();
  }

  function prepare(mode) {
    const program = data.programs.find(item => item.id === route[1]);
    const role = getRole(data, program?.roleVersionId);
    if (!program || !role) throw new Error("请先保存有效的角色与节目");
    if (appearanceBusy(program.id)) throw new Error("请等待本场形象上传完成");
    if (!runtime.prepare(program, role, data.assets, mode, directorAppearance()?.appearanceId)) throw new Error("已有活动场次，请先结束该场");
    pendingLooks.delete(program.id);
    showPreflight();
  }

  function transition(index) {
    const s = runtime.session;
    if (!s || s.phase !== "running" || index === s.index) return;
    const segment = runtime.segment;
    const unfinished = segment.type === "live" ? s.cursor < runtime.cues.length || !!s.task : !s.clipEnded;
    if (unfinished && !window.confirm(`提前结束「${segment.name}」，切换至「${s.program.segments[index].name}」？`)) return;
    sendStage({ from: "workbench", type: "stop-speech" });
    runtime.jump(index);
    selectedTarget = index;
    drawDirector();
  }

  async function roleAction(action) {
    if (action === "pick-image") document.getElementById("image-file").click();
    if (action === "pick-voice") document.getElementById("voice-file").click();
    if (action === "expand-persona") {
      openModal("编辑角色人设", `<label class="field-label" for="big-persona">人设</label>
        <textarea id="big-persona" class="persona-expanded" maxlength="2000">${h(draft.persona)}</textarea>`,
        btn("取消", "close-modal") + btn("应用人设", "apply-persona", { cls: "primary" }), "persona");
      document.getElementById("big-persona").focus();
    }
    if (action === "apply-persona") {
      draft.persona = document.getElementById("big-persona").value;
      dirty = true;
      closeModal();
      render();
      document.getElementById("persona").focus();
    }
    if (action === "remove-image") {
      window.speechSynthesis?.cancel();
      draft.referenceId = "";
      dirty = true;
      render();
    }
    if (action === "try-voice") {
      if (!draft.voice) throw new Error("请先选择音色");
      const asset = data.assets.find(item => item.id === draft.voice && item.kind === "audio");
      if (asset) {
        const src = await assetUrl(asset);
        openModal("试听音色样本", `<p class="hint spaced">${h(asset.name)}</p><audio class="sample-player" controls autoplay src="${h(src)}"></audio>`);
        return;
      }
      speak("你好，欢迎来到 PersonaFlow。", draft.voice);
      notice("正在播放本地试听");
    }
    if (action === "trial") {
      validateCue(draft.trialSpeech, draft.trialAction);
      if (draft.trialSpeech.trim() && !draft.voice) throw new Error("请先选择音色");
      speak(draft.trialSpeech, draft.voice);
      setContent("trial-result", `<strong>彩排试播</strong>${draft.trialSpeech.trim() ? `<br>台词　${h(draft.trialSpeech)}` : ""}
        ${draft.trialAction.trim() ? `<br>动作　${h(draft.trialAction)}` : ""} ${btn("停止试播", "stop-trial", { cls: "small" })}`);
    }
    if (action === "stop-trial") {
      window.speechSynthesis?.cancel();
      document.querySelector("#trial-result").textContent = "已停止试播";
    }
    if (action === "save-role") saveRole();
  }

  async function programAction(action, id) {
    const segment = draft.segments[segmentIndex];
    if (action === "program-tab") {
      programTab = id;
      if (segment?.menuId) selectedMenuId = segment.menuId;
      render();
      return;
    }
    if (action === "reuse-interaction") return showInteractionPresets();
    if (action === "apply-interaction-preset") {
      const source = interactionPreset(id);
      if (!source) return;
      draft.interaction = clone(source);
      dirty = true;
      closeModal();
      render();
      notice("已复制规则到当前节目，保存后生效");
      return;
    }
    if (action === "apply-rule") return applyRule();
    const menu = draft.menus.find(item => item.id === selectedMenuId);
    if (action === "add-rule") return showRule(draft.interaction.rules, draft.interaction.rules.length, "global");
    if (action === "add-menu-rule" && menu) return showRule(menu.rules, menu.rules.length, "menu");
    if (["edit-rule", "rule-up", "remove-rule"].includes(action)) {
      const globalList = draft.interaction.rules;
      const scope = globalList.some(item => item.id === id) ? "global" : "menu";
      const list = scope === "global" ? globalList : menu?.rules;
      const index = list?.findIndex(item => item.id === id);
      if (index === undefined || index < 0) return;
      if (action === "edit-rule") return showRule(list, index, scope);
      if (action === "rule-up") swap(list, index, -1);
      if (action === "remove-rule") list.splice(index, 1);
      dirty = true;
      render();
      return;
    }
    if (action === "add-menu") {
      const next = { id: makeId(), name: "新节目单", rules: [] };
      draft.menus.push(next);
      selectedMenuId = next.id;
      dirty = true;
      render();
      document.getElementById("menu-name").select();
      return;
    }
    if (action === "remove-menu" && menu) {
      if (!window.confirm(`删除节目单「${menu.name}」？挂载它的段落会解除节目单绑定。`)) return;
      draft.menus = draft.menus.filter(item => item.id !== menu.id);
      for (const item of draft.segments) if (item.menuId === menu.id) {
        item.menuId = "";
        item.menuEnabled = false;
      }
      selectedMenuId = draft.menus[0]?.id ?? "";
      dirty = true;
      render();
      return;
    }
    if (action === "add-segment") openModal("添加段落",
      `<div class="stack">${Object.entries(segmentLabels).map(([key, label]) => btn(label, "insert-segment", { id: key })).join("")}</div>`);
    if (action === "insert-segment") {
      draft.segments.push(newSegment(id));
      segmentIndex = draft.segments.length - 1;
      dirty = true;
      closeModal();
      render();
      document.querySelector("#segment-name")?.focus();
    }
    if (action === "select-segment") {
      segmentIndex = Number(id);
      render();
    }
    if (["segment-up", "segment-down", "remove-segment"].includes(action) && segment) {
      if (action === "remove-segment") {
        if (!window.confirm(`删除段落「${segment.name || "未命名段落"}」？`)) return;
        draft.segments.splice(segmentIndex, 1);
        segmentIndex = Math.max(0, Math.min(segmentIndex, draft.segments.length - 1));
      } else segmentIndex = swap(draft.segments, segmentIndex, action === "segment-up" ? -1 : 1);
      dirty = true;
      render();
    }
    if (["cue-add", "cue-up", "cue-down", "cue-remove"].includes(action) && segment?.type === "live" && segment.scriptMode !== "topic") {
      if (action === "cue-add") segment.cues.push(newCue());
      else if (action === "cue-remove") segment.cues.splice(Number(id), 1);
      else swap(segment.cues, Number(id), action === "cue-up" ? -1 : 1);
      dirty = true;
      render();
      if (action === "cue-add") document.getElementById(`speech-${segment.cues.length - 1}`)?.focus();
    }
    if (action === "choose-clip") {
      const assets = roleVideos(data, draft.roleVersionId);
      openModal("从素材库选择视频", `<div class="stack">${assets.map(asset =>
        btn(`${h(asset.name)} · ${clock(asset.duration)}`, "use-clip", { id: asset.id })).join("") ||
        '<p class="hint">请选择直播角色，并在该角色的素材库上传视频。</p>'}</div>`);
    }
    if (action === "use-clip") {
      segment.assetId = id;
      closeModal();
      dirty = true;
      render();
    }
    if (action === "preview-clip") await previewVideo(segment.assetId);
    if (action === "save-program") saveProgram();
    if (action === "rehearse-program") {
      if (runtime.active) {
        if (runtime.session.program.id !== draft.id) throw new Error("已有其他节目正在彩排，请先结束场次");
        if (dirty && !window.confirm("当前场次仍使用已保存版本。放弃本页修改并进入导播台？")) return;
        dirty = false;
        go(`#director/${draft.id}`);
        return;
      }
      const saved = !draft.id || dirty ? saveProgram() : draft;
      go(`#director/${saved.id}`);
    }
  }

  function directorAction(action, id) {
    const s = runtime.session;
    if (action === "prepare-rehearsal") prepare("rehearsal");
    if (action === "prepare-formal") prepare("formal");
    if (action === "preflight") showPreflight();
    if (action === "open-stage") openStage();
    if (action === "pick-appearance") document.getElementById(id)?.click();
    if (action === "toggle-check") runtime.check(id, !s.checks[id]);
    if (action === "start" && canStart()) {
      closeModal();
      runtime.start();
      rememberInteraction(s);
    }
    if (action === "advance") runtime.setAdvance(!s.automatic);
    if (action === "target") {
      selectedTarget = Number(id);
      drawDirector();
    }
    if (action === "next") transition(s.index + 1);
    if (action === "jump") transition(selectedTarget);
    if (action === "retry-segment") runtime.retrySegment();
    if (action === "filter") {
      filter = id;
      drawEvents();
    }
    if (action === "auto-response") runtime.setAutoReplies(!s.autoReplies);
    if (action === "end" && window.confirm(s.mode === "formal" ? "确认结束这场模拟直播？" : "确认结束本场彩排？")) {
      sendStage({ from: "workbench", type: "stop-speech" });
      runtime.end();
      popup?.close();
      closeModal();
      notice("场次已结束。实际播出复盘由直播伴侣提供。");
    }
  }

  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const { action, id } = button.dataset;
    if (action === "close-modal") {
      closeModal();
      return;
    }
    try {
      if (!account) {
        if (["login", "register"].includes(action)) showAccount(action);
        if (action === "demo-login") {
          signInDemo();
          switchAccount();
        }
        return;
      }
      if (action === "role-history") return showHistory(data.roles.find(item => item.id === id));
      if (action === "select-role-version") return showHistory(historyRecord, id);
      if (action === "logout" && verifyAccountSwitch()) {
        signOut();
        switchAccount("");
        return;
      }
      if (route[0] === "role") await roleAction(action);
      if (route[0] === "library") await libraryAction(action, id);
      if (route[0] === "program") await programAction(action, id);
      if (route[0] === "director") directorAction(action, id);
    } catch (error) { notice(error.message); }
  });

  modal.addEventListener("change", event => {
    const field = event.target;
    if (["rule-type", "rule-mode"].includes(field.id)) refreshRuleFields();
    if (field.id === "session-appearance") updateAppearance(runtime.session, field.value);
    if (field.id === "session-interaction") {
      const s = runtime.session;
      const source = field.value === "program" ? s.baseInteraction : interactionPreset(field.value);
      if (source) runtime.setInteraction(field.value, source);
    }
    if (field.id === "appearance-file") uploadAppearance(field.files[0], runtime.session);
  });

  modal.addEventListener("submit", async event => {
    const form = event.target;
    if (form.id !== "account-form") return;
    event.preventDefault();
    const submit = form.querySelector("[type=submit]");
    if (submit.disabled) return;
    submit.disabled = true;
    try {
      if (!verifyAccountSwitch()) return;
      await authenticate(form.dataset.mode, form.querySelector("#account-name").value, form.querySelector("#account-password").value);
      switchAccount();
    } catch (error) {
      const status = form.querySelector("#account-error");
      status.textContent = error.message;
    } finally { submit.disabled = false; }
  });

  view.addEventListener("submit", event => {
    if (event.target.id !== "test-event") return;
    event.preventDefault();
    const type = document.getElementById("test-type").value;
    const viewer = type === "follow" || type === "entry" ? `晚归的猫 ${++testViewer}` : "迟点睡";
    const comment = document.getElementById("comment");
    const input = { type, viewer };
    if (type === "comment") {
      input.text = comment.value.trim();
      if (!input.text) return notice("请先填写一条测试评论");
      comment.value = "";
    } else if (type === "gift") {
      input.quantity = Number(document.getElementById("test-quantity").value);
      if (!Number.isInteger(input.quantity) || input.quantity < 1 || input.quantity > 100000) return notice("数量须为 1～100000 的整数");
      input.gift = document.getElementById("test-gift-name").value.trim();
      if (!input.gift) return notice("请填写礼物名称");
      try { input.unitDiamonds = optionalInteger("test-diamonds", "单个礼物价值"); }
      catch (error) { return notice(error.message); }
    } else if (type === "entry") {
      try { input.viewerLevel = optionalInteger("test-level", "进场观众等级"); }
      catch (error) { return notice(error.message); }
    } else if (type === "like") {
      input.viewer = document.getElementById("test-liker").value.trim();
      input.totalLikes = Number(document.getElementById("test-total-likes").value);
      if (!input.viewer || !Number.isSafeInteger(input.totalLikes) || input.totalLikes < 1)
        return notice("请输入通知中的观众昵称和累计赞数");
    }
    runtime.addEvent(input);
  });

  window.addEventListener("hashchange", navigate);
  window.addEventListener("pageshow", event => {
    if (event.persisted && currentAccount()?.id !== account?.id) location.reload();
  });
  window.addEventListener("beforeunload", event => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  if (account) {
    const accountAccess = document.getElementById("account-access");
    accountAccess.innerHTML = `<span class="hint">${h(account.name)}</span>${btn("退出账号", "logout", { cls: "small" })}`;
    accountAccess.hidden = false;
    document.getElementById("workbench-nav").hidden = false;
    document.getElementById("workbench-top").hidden = false;
    setInterval(() => {
      runtime.tick();
      if (route[0] === "director") drawProgress();
    }, 200);
    sendStage({ from: "workbench", type: "ping" });
  }
  navigate();
})();
