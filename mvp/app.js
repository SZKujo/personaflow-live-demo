(() => {
  "use strict";

  const {
    STAGE_CHANNEL, STAGE_SIZE, accountKey, assetUrl, clone, clock, currentAccount, authenticate, signInDemo, signOut,
    getDuration, getRole, html: h, importAsset, keywordTerms, loadData, makeId, newCue, newInteraction,
    newRule, newSegment, availableToRole, roleReferenceId, roleVideos, programVideoIds,
    saveData, segmentLabels, speak, connectStage, triggerUsesCount, voices,
  } = globalThis.PersonaFlowMvp;
  const { StageSurface } = globalThis.PersonaFlowMvp;
  const { BroadcastSession } = globalThis.PersonaFlowMvp;
  const { btn, directorView, interactionPolicyDetails, libraryView, pill, programEditor, programsList, refreshTimeline, roleEditor, rolesList, ruleEditor } = globalThis.PersonaFlowMvp;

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
  let libraryKind = "all";
  let appearanceUpload;
  const pendingLooks = new Map();
  const pendingStrategies = new Map();
  let filter = "all";
  let toastTimer;
  let surface;
  let popup;

  const runtime = account ? new BroadcastSession(
    () => {
      publishStage();
      if (route[0] === "director") drawDirector();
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
      const asset = [...data.assets, ...(draft?.pendingAssets ?? [])].find(item => item.id === image.dataset.asset);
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
      libraryRoleId = id === "public" || id === "unassigned" ? "public" : getRole(data, id)?.id ?? "all";
    }
    if (page === "role") {
      const record = data.roles.find(item => item.id === id);
      if (!record && id !== "new") return go("#roles");
      const saved = record;
      draft = {
        name: saved?.name ?? "", persona: saved?.persona ?? "", voice: saved?.voice ?? "",
        referenceId: roleReferenceId(saved),
        customVoiceId: saved?.customVoiceId ?? "",
        recordId: record?.id, pendingAssets: [],
        trialSpeech: "今天过得怎么样？", trialAction: "保持坐姿，抬右手到肩旁，轻摆两下，再放回桌面。",
      };
    }
    if (page === "program") {
      const program = data.programs.find(item => item.id === id);
      if (!program && id !== "new") return go("#programs");
      draft = program ? clone(program) : { name: "", version: 0, roleId: "", segments: [], interaction: newInteraction(), menus: [] };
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
        view.innerHTML = libraryView(data, libraryRoleId, libraryKind);
        break;
      case "roles":
        title("", "roles", '<a class="button primary" href="#role/new">新建角色</a>');
        view.innerHTML = rolesList(data);
        break;
      case "role":
        title(draft.recordId ? draft.name : "新建角色", "roles",
          `<a class="button" href="#roles">返回角色列表</a>${btn("保存角色", "save-role", { cls: "primary", disabled: draft.uploading })}`);
        view.innerHTML = roleEditor(draft, [...data.assets, ...draft.pendingAssets]);
        break;
      case "program":
        title(draft.name || "新建节目", "programs",
          `${btn("保存节目", "save-program")}${btn("准备开播", "launch-program", { cls: "primary" })}`);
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
      if (el.dataset.program === "roleId") return;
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
      if (!el.dataset.part) refreshTimeline(document.querySelector("#timeline"), draft, segmentIndex, roleVideos(data, draft.roleId));
    }
  }
  view.addEventListener("input", readInput);
  view.addEventListener("change", event => {
    if (event.target.id === "image-file" && event.target.files[0]) setRoleAsset(event.target.files[0], "image");
    if (event.target.id === "voice-file" && event.target.files[0]) setRoleAsset(event.target.files[0], "audio");
    if (event.target.id === "library-role") go(`#library/${encodeURIComponent(event.target.value)}`);
    if (event.target.id === "library-kind") {
      libraryKind = event.target.value;
      render();
    }
    if (event.target.id === "director-appearance-file") uploadAppearance(event.target.files[0], directorAppearance());
    if (event.target.id === "session-interaction") {
      pendingStrategies.set(route[1], event.target.value);
      setContent("strategy-detail", strategyDetail(directorAppearance()));
    }
    if (event.target.id === "capture-ready") runtime.check("audio", event.target.checked);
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

  });

  function changeProgramRole(select) {
    const clips = new Set(roleVideos(data, select.value).map(asset => asset.id));
    const bindings = [...draft.segments, ...draft.menus.flatMap(menu => menu.rules)]
      .filter(item => item.assetId && !clips.has(item.assetId));
    if (bindings.length && !window.confirm("切换角色后将清除该角色不可用的视频绑定。继续切换？")) {
      select.value = draft.roleId;
      return;
    }
    for (const item of bindings) {
      item.assetId = "";
      if (item.mode === "clip" || (item.mode === "fixed" && !item.speech && !item.action)) item.enabled = false;
    }
    draft.roleId = select.value;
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
      if (kind === "image" && editing.recordId) asset.roleIds = [editing.recordId];
      if (editing.recordId) commit({ ...data, assets: [...data.assets, asset] });
      else editing.pendingAssets.push(asset);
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

  async function previewVideo(id) {
    const asset = data.assets.find(item => item.id === id && item.kind === "video");
    if (!asset) throw new Error("请先选择视频");
    const src = await assetUrl(asset);
    openModal(asset.name, `<video class="asset-preview" src="${h(src)}" controls autoplay playsinline></video>
      <p class="hint spaced">${h(asset.description || "待补充视频描述")}</p>`);
  }

  function assetUsers(id) {
    const roleIds = new Set(data.roles.filter(role => roleReferenceId(role) === id).map(role => role.id));
    for (const program of data.programs) {
      if (programVideoIds(program).has(id)) roleIds.add(program.roleId);
    }
    const active = runtime.active && runtime.session;
    if (active && (active.appearanceId === id || programVideoIds(active.program).has(id))) roleIds.add(active.program.roleId || active.role.id);
    return roleIds;
  }

  function editAsset(kind, asset) {
    const roleIds = asset?.roleIds ?? (getRole(data, libraryRoleId) ? [libraryRoleId] : []);
    openModal(asset ? "编辑素材" : kind === "video" ? "上传视频" : "上传图片",
      `<form class="stack" id="asset-form" data-kind="${kind}" data-id="${h(asset?.id)}">
        ${asset ? `<label class="field-label">素材名称<input name="asset-name" value="${h(asset.name)}" required maxlength="150"></label>`
          : `<label class="field-label">选择文件<input type="file" name="file" accept="${kind === "video" ? "video/mp4" : "image/jpeg,image/png"}" required></label>`}
        ${kind === "video" ? `<div><label class="field-label" for="asset-description">视频描述（必填）</label>
          <textarea id="asset-description" name="description" maxlength="500" rows="4" required placeholder="写明视频里播了什么，例如：嘉欣站起身跳了一段舞，结尾挥手致意。">${h(asset?.description)}</textarea></div>
          <p class="hint">视频完整播完后，主播会用这段描述承接话题或回应观众。</p>` : ""}
        <fieldset class="role-bindings"><legend>适用角色</legend>
          <p class="hint">可多选。未选择角色时为公共素材。</p>
          ${data.roles.map(role => `<label class="check-control"><input type="checkbox" name="role" value="${h(role.id)}"${roleIds.includes(role.id) ? " checked" : ""}>${h(role.name)}</label>`).join("")}
        </fieldset>
        <div class="buttons">${btn("取消", "close-modal")}<button class="primary" type="submit">${asset ? "保存素材" : "上传并保存"}</button></div>
      </form>`);
  }

  async function saveLibraryAsset(form) {
    const fields = new FormData(form);
    const { kind, id } = form.dataset;
    const existing = data.assets.find(asset => asset.id === id);
    const roleIds = fields.getAll("role").filter(roleId => getRole(data, roleId));
    if (existing && [...assetUsers(id)].some(roleId => !availableToRole({ roleIds }, roleId))) {
      throw new Error("素材正被角色、节目或当前场次引用，请保留这些角色的使用范围");
    }
    const description = fields.get("description")?.trim();
    if (kind === "video" && !description) throw new Error("请填写视频描述");
    const name = fields.get("asset-name")?.trim();
    if (existing && !name) throw new Error("请填写素材名称");
    const asset = existing ? { ...existing, name } : await importAsset(fields.get("file"), kind);
    Object.assign(asset, { roleIds }, kind === "video" ? { description } : {});
    const assets = existing ? data.assets.map(item => item.id === id ? asset : item) : [...data.assets, asset];
    commit({ ...data, assets });
    if (modal.contains(form)) closeModal();
    if (route[0] === "library") render();
    notice(existing ? "素材已保存" : "素材已上传");
  }

  async function libraryAction(action, id) {
    const asset = data.assets.find(item => item.id === id);
    if (action === "library-upload") {
      libraryKind = id;
      editAsset(id);
    }
    if (action === "library-preview" && asset) {
      if (asset.kind === "video") await previewVideo(id);
      else openModal(asset.name, `<img class="asset-preview" src="${h(await assetUrl(asset))}" alt="${h(asset.name)}">`);
    }
    if (action === "library-edit" && asset) editAsset(asset.kind, asset);
    if (action === "library-remove" && asset) {
      if (assetUsers(id).size) throw new Error("角色、节目或当前场次正在使用此素材，请先解除引用");
      if (!window.confirm(`从素材库移除「${asset.name}」？`)) return;
      commit({ ...data, assets: data.assets.filter(item => item.id !== id) });
      render();
    }
  }

  function saveRole() {
    if (draft.recordId && !dirty) return notice("角色已保存");
    const { name, persona, voice, customVoiceId, referenceId, pendingAssets } = draft;
    if (!name.trim()) throw new Error("请输入角色名称");
    if (!persona.trim()) throw new Error("请填写人设");
    const assets = [...data.assets, ...pendingAssets];
    if (!voices.some(item => item.id === voice) && !assets.some(item => item.id === voice && item.kind === "audio"))
      throw new Error("请选择音色");
    if (!assets.some(item => item.id === referenceId && item.kind === "image")) throw new Error("请上传或选择一张直播参考图");
    const id = draft.recordId || makeId();
    const role = { id, name: name.trim(), persona: persona.trim(), voice, customVoiceId, referenceId };
    const roles = draft.recordId ? data.roles.map(item => item.id === id ? role : item) : [role, ...data.roles];
    for (const asset of pendingAssets) if (asset.kind === "image") asset.roleIds = [id];
    commit({ ...data, roles, assets });
    draft.pendingAssets = [];
    draft.recordId = id;
    dirty = false;
    history.replaceState(null, "", `#role/${encodeURIComponent(id)}`);
    route = ["role", id];
    render();
    notice("角色已保存");
  }

  function saveProgram() {
    if (draft.id && !dirty) {
      notice("节目已保存");
      return draft;
    }
    if (!draft.name.trim()) throw new Error("请输入节目名称");
    if (!getRole(data, draft.roleId)) throw new Error("请选择可用的直播角色");
    const videos = roleVideos(data, draft.roleId);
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
    modal.classList.toggle("wide-dialog", mode === "persona");
    modal.innerHTML = `<div class="panel-header between"><h2>${h(titleText)}</h2>${btn("关闭", "close-modal", { cls: "ghost small" })}</div>
      <div class="modal-body">${body}<p class="error modal-error" role="alert" hidden></p></div>
      ${footer ? `<div class="buttons dialog-footer">${footer}</div>` : ""}`;
    if (!modal.open) modal.showModal();
  }

  function closeModal() {
    if (modal.open) modal.close();
    modal.replaceChildren();
  }
  modal.addEventListener("close", () => {
    if (!modal.open) closeModal();
  });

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
    openModal(scope === "menu" ? "编辑节目项" : "编辑互动触发", ruleEditor(rule, scope, roleVideos(data, draft.roleId)),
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

  function interactionPresets(roleId, programId) {
    const role = getRole(data, roleId);
    const history = (data.interactionHistory ?? []).filter(item => item.roleId === role?.id);
    const previous = data.programs.filter(program => program.id !== programId && program.roleId === role?.id);
    return { role, history, previous };
  }

  function policyLabel(interaction, programName) {
    return interaction.name?.trim() || `${programName} · 互动策略`;
  }

  function historyLabel(item) {
    const date = item.usedAt ? new Date(item.usedAt).toLocaleString("zh-CN", {
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false,
    }) : "";
    return [policyLabel(item.interaction, item.name), item.interaction.name?.trim() ? item.name : "", date].filter(Boolean).join(" · ");
  }

  function showInteractionPresets() {
    const { role, history, previous } = interactionPresets(draft.roleId, draft.id);
    openModal("复用互动规则", `<div class="stack">
      ${btn("使用内置默认", "apply-interaction-preset", { id: "default" })}
      <p class="hint">${role ? `同一角色 · ${h(role.name)}` : "选择直播角色后可查看该角色以往节目的规则。"}</p>
      ${history.map(item => btn(h(historyLabel(item)), "apply-interaction-preset", { id: item.id })).join("")}
      ${previous.map(program => btn(`${h(policyLabel(program.interaction, program.name))} · ${program.interaction.rules.length} 条规则`, "apply-interaction-preset", { id: program.id })).join("")
        || (role && !history.length ? '<p class="hint">该角色暂无可复用记录。</p>' : "")}
    </div>`, btn("取消", "close-modal"));
  }

  function interactionPreset(id) {
    if (id === "default") return newInteraction();
    return (data.interactionHistory ?? []).find(item => item.id === id)?.interaction ??
      data.programs.find(program => program.id === id)?.interaction;
  }

  function rememberInteraction(s) {
    const roleId = s.program.roleId;
    const history = data.interactionHistory ?? [];
    const interaction = clone(s.program.interaction);
    const ruleContent = policy => JSON.stringify(policy, (key, value) => key === "id" ? undefined : value);
    const content = ruleContent(interaction);
    const equivalent = history.find(item => item.roleId === roleId && item.name === s.program.name && ruleContent(item.interaction) === content);
    const recent = { id: equivalent?.id ?? makeId(), roleId, name: s.program.name, usedAt: Date.now(), interaction };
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
    const assets = s.assets ?? data.assets;
    const playingVideo = ["running", "awaiting_stop"].includes(s.phase) && segment?.type !== "live";
    if (s.task?.assetId) return { type: "video", asset: assets.find(asset => asset.id === s.task.assetId),
      visit: s.task.id, elapsed: (Date.now() - s.task.startedAt) / 1000 };
    return {
      type: playingVideo ? segment.type : "live",
      asset: assets.find(asset => asset.id === (playingVideo ? segment.assetId : s.appearanceId)),
      visit: s.visit,
      elapsed: runtime.elapsed,
      finished: s.clipEnded,
    };
  }

  function publishStage() {
    const snapshot = stageSnapshot();
    sendStage({ from: "workbench", type: "source", snapshot });
  }

  const sendStage = account ? connectStage(channelName, () => popup, message => {
    if (message?.from !== "stage" || !runtime.active) return;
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
      sendStage({ from: "workbench", type: "fit-window" });
      publishStage();
      return;
    }
    const url = new URL("stage.html", location.href);
    url.searchParams.set("channel", channelName);
    url.hash = "";
    popup = window.open(url, channelName, `popup,width=${STAGE_SIZE.width},height=${STAGE_SIZE.height}`);
    if (!popup) notice("请允许弹出窗口后重试");
  }

  const setContent = (id, value) => { document.getElementById(id).innerHTML = value; };

  function directorAppearance() {
    const program = data.programs.find(item => item.id === route[1]);
    const role = getRole(data, program?.roleId);
    if (!role) return null;
    const pending = pendingLooks.get(program.id);
    const image = data.assets.find(asset => asset.id === pending && availableToRole(asset, role.id));
    return { program, role, appearanceId: image?.id ?? roleReferenceId(role) };
  }

  function appearanceBusy(programId) {
    return appearanceUpload?.program.id === programId;
  }

  function lookCards(images, currentId, defaultId, action, disabled = false) {
    if (!images.length) return "";
    return `<div class="look-grid">${images.map(asset => `<button type="button" class="look-card"
      data-action="${action}" data-id="${h(asset.id)}" aria-pressed="${asset.id === currentId}"${disabled ? " disabled" : ""}>
      <img data-asset="${h(asset.id)}" alt="">
      <span>${asset.id === defaultId ? "角色默认参考图" : h(asset.name)}</span>
      ${asset.id === currentId ? pill("已选择", "good") : ""}
    </button>`).join("")}</div>`;
  }

  function showAppearance(s) {
    const defaultId = roleReferenceId(s.role);
    const images = data.assets.filter(asset => asset.kind === "image" && availableToRole(asset, s.role.id));
    const ordered = [...images.filter(asset => asset.id === defaultId), ...images.filter(asset => asset.id !== defaultId).reverse()];
    const uploading = appearanceBusy(s.program.id);
    return `<section class="check-section">
      <div class="between"><h2>本场形象</h2>${btn(uploading ? "正在读取图片…" : "上传本场妆造", "pick-appearance", { cls: "small", disabled: uploading })}</div>
      <input id="director-appearance-file" type="file" accept="image/jpeg,image/png" hidden>
      <p class="hint">选择该角色或公共素材中的图片。上传 9:16 妆造会自动加入该角色的素材库。</p>
      ${lookCards(ordered, s.appearanceId, defaultId, "use-appearance", uploading) || '<p class="empty">暂无可用图片，请先上传。</p>'}
    </section>`;
  }

  function sessionPolicy(s) {
    return interactionPreset(pendingStrategies.get(s.program.id)) ?? s.program.interaction;
  }

  function strategyDetail(s) {
    const rules = sessionPolicy(s).rules.filter(rule => rule.enabled);
    const types = [...new Set(rules.map(rule => globalThis.PersonaFlowMvp.eventTypes[rule.type]))].join("、");
    return rules.length ? `${rules.length} 条已启用 · ${h(types)}` : "没有启用的全局规则";
  }

  function showSessionInteraction(s) {
    const { history, previous } = interactionPresets(s.role.id, s.program.id);
    const chosen = pendingStrategies.get(s.program.id) ?? "program";
    const option = (id, name) => `<option value="${h(id)}"${id === chosen ? " selected" : ""}>${h(name)}</option>`;
    return `<section class="check-section strategy-choice">
      <label class="field-label" for="session-interaction">本场互动策略</label>
      <div class="inline-field"><select id="session-interaction">
        ${option("program", `${policyLabel(s.program.interaction, s.program.name)}（当前节目）`)}
        ${option("default", "内置默认策略")}
        ${history.length ? `<optgroup label="该角色使用记录">${history.map(item => option(item.id, historyLabel(item))).join("")}</optgroup>` : ""}
        ${previous.length ? `<optgroup label="该角色的其他节目">${previous.map(item => option(item.id, policyLabel(item.interaction, item.name))).join("")}</optgroup>` : ""}
      </select><button type="button" data-action="show-session-policy" aria-haspopup="dialog">查看策略详情</button></div>
      <p class="hint" id="strategy-detail">${strategyDetail(s)}</p><p class="hint">段落节目单按节目编排执行。</p>
    </section>`;
  }

  function showSessionPolicy() {
    const setup = directorAppearance();
    const selected = document.getElementById("session-interaction")?.selectedOptions[0];
    if (!setup || !selected) return;
    openModal("本场互动策略详情",
      `<section aria-label="已选策略"><h3>${h(selected.textContent)}</h3>${interactionPolicyDetails(sessionPolicy(setup), data.assets)}</section>`);
  }

  function updateAppearance(s, assetId) {
    if (!s || !assetId || appearanceBusy(s.program.id)) return;
    pendingLooks.set(s.program.id, assetId);
    if (route[0] === "director") {
      drawDirector();
      view.querySelector(`[data-action="use-appearance"][aria-pressed="true"]`)?.focus();
    }
  }

  async function uploadAppearance(file, s) {
    if (!file || !s || appearanceUpload) return;
    appearanceUpload = s;
    drawDirector();
    try {
      const asset = await importAsset(file, "image");
      asset.roleIds = [s.role.id];
      commit({ ...data, assets: [...data.assets, asset] });
      pendingLooks.set(s.program.id, asset.id);
    } catch (error) { notice(error.message); }
    finally {
      appearanceUpload = undefined;
      if (route[0] === "director") drawDirector();
    }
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
    }).join("") || '<p class="empty">等待接收直播间互动。</p>');
    document.querySelectorAll('[data-action="filter"]').forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.id === filter)));
  }

  function drawDirection(step, session) {
    const panel = document.getElementById("live-direction");
    panel.hidden = step !== 2;
    if (panel.hidden) return;

    const form = document.getElementById("live-direction-form");
    const input = document.getElementById("live-direction-text");
    const canDirect = Boolean(runtime.canDirect);
    const instruction = session.directorInstruction;
    if (form.dataset.visit !== session.visit) {
      form.dataset.visit = session.visit;
      input.value = "";
    }
    input.disabled = !canDirect;
    form.querySelector('[type="submit"]').disabled = !canDirect;
    form.querySelector('[data-action="clear-live-direction"]').disabled = !instruction;
    const hint = document.getElementById("live-direction-hint");
    const message = !session.checks.source ? "请先打开节目窗口。"
      : !canDirect ? "仅在主题发挥或可自主回应的实时段内可用。"
      : runtime.segment.scriptMode === "topic" ? "当前内容结束后，主播按指令接回话题。指令在本段有效。"
      : "下次模型自主回应时使用。指令在本段有效。";
    if (hint.textContent !== message) hint.textContent = message;
    const status = document.getElementById("live-direction-status");
    const text = instruction ? `${instruction.applied ? "已用于生成" : "等待生成"} · ${instruction.text}` : "";
    if (status.textContent !== text) status.textContent = text;
    status.hidden = !text;
  }

  function drawDirector() {
    if (!surface || !document.getElementById("session-summary")) return;
    const s = runtime.session;
    const current = s?.program.id === route[1] ? s : null;
    const phase = current?.phase;
    const step = !current || phase === "ended" ? 0 : phase === "ready" ? 1 : 2;
    setContent("live-steps", ["配置本场", "连接直播伴侣", "导播与收播"].map((label, index) =>
      `<li${index === step ? ' aria-current="step"' : ""}${index < step ? ' class="passed"' : ""}><span>${index + 1}</span>${label}</li>`).join(""));
    const monitor = document.getElementById("director-monitor");
    monitor.hidden = step === 0;
    monitor.classList.toggle("capture", step === 1);
    monitor.classList.toggle("on-air", step === 2);
    document.getElementById("interaction-monitor").hidden = step !== 2;
    document.getElementById("live-timeline").hidden = phase !== "running";
    drawDirection(step, current);
    if (step === 0) {
      const appearance = directorAppearance();
      const busy = appearanceBusy(route[1]);
      title("准备开播", "programs", `<a class="button" href="#program/${h(route[1])}">节目编排</a>`);
      setContent("session-summary", (phase === "ended" ? pill("上一场已结束", "good") : "") +
        (appearance ? pill(`角色 · ${appearance.role.name}`) : ""));
      setContent("director-setup", appearance ? `<div class="panel panel-body launch-setup">
        ${showAppearance(appearance)}${showSessionInteraction(appearance)}
        <div class="buttons spaced">${btn("正式开播 · 打开节目窗口", "prepare-formal", { cls: "primary", disabled: busy || !appearance.appearanceId })}</div>
        <p class="hint">生成独立节目画面。抖音开播在直播伴侣完成。</p>
      </div>` : '<p class="empty">请先在节目编排中选择有效的直播角色。</p>');
      hydrateImages(document.getElementById("director-setup"));
      surface.show();
      return;
    }
    setContent("director-setup", "");
    const segment = runtime.segment;
    const phases = { ready: "准备采集", running: "节目运行中", awaiting_stop: "待收播" };
    const running = s.phase === "running";
    const stageButton = btn("打开节目窗口", "open-stage");
    const topActions = stageButton + (step === 1
      ? btn("返回配置", "return-setup") : btn("结束场次", "end", { cls: "danger" }));
    title(step === 1 ? "连接直播伴侣" : "导播台", "programs", topActions);
    setContent("session-summary", pill(`角色 · ${s.role.name}`) +
      pill(phases[s.phase], running ? "good" : "") +
      pill(s.checks.source ? "窗口已连接" : "窗口待连接", s.checks.source ? "good" : "pending"));
    surface.show(stageSnapshot());
    setContent("source-badge", pill(s.task?.assetId ? "互动节目" : running ? segmentLabels[segment.type] : "节目预备画面"));
    setContent("preview-caption", s.task ?
      `<div class="stack">${s.task.speech ? `<small>台词　${h(s.task.speech)}</small>` : ""}${s.task.action ? `<small>动作　${h(s.task.action)}</small>` : ""}</div>` :
      `<small>${h(segment?.name || "等待节目")}${s.clipEnded && running ? " · 已播完，等待切换" : ""}</small>`);
    setContent("advance-badge", pill(running ? (s.automatic ? "自动推进" : "手动推进") : phases[s.phase], running ? "good" : ""));
    setContent("control-title", step === 1 ? "采集与开播" : "播出进度");
    if (step === 1) {
      setContent("progress", `<h2>将节目窗口添加到直播伴侣</h2>
        <ol class="capture-instructions"><li>在节目窗口点击「开启节目声音」，回到这里试听。</li>
        <li>在抖音直播伴侣采集该窗口和音频，预览确认画面、声音和排版。</li>
        <li>在直播伴侣开播后，回到这里开始节目。</li></ol>
        <label class="check-control"><input type="checkbox" id="capture-ready"${s.checks.audio ? " checked" : ""}${s.checks.source ? "" : " disabled"}>已确认直播伴侣有画有声</label>
        ${account.demo ? '<p class="hint spaced">演示时可在本页模拟确认，开场展示示例互动。</p>' : ""}`);
      setContent("director-controls", btn("试听节目声音", "check-sound", { disabled: !s.checks.source }) +
        btn("已在直播伴侣开播，开始节目", "start", { cls: "primary", disabled: !runtime.canStart }));
      setContent("run-segments", "");
      return;
    }
    setContent("progress", running ? `<h2>${h(segment.name)}</h2>
      <div class="between"><small class="code-time"><span id="elapsed">00:00</span> / ${clock(segment.seconds)}</small><small>实际 / 计划</small></div>
      <div class="time-track" aria-hidden="true"><i id="progress-bar"></i></div>
      <div id="limit-note" hidden>${pill("剧本继续演绎", "pending")} <small id="overtime" class="code-time"></small></div>
      ${segment.type === "live" && segment.scriptMode !== "topic" ? `<p class="hint">${Math.min(s.cursor, runtime.cues.length)} / ${runtime.cues.length} 条已完成</p>` : ""}
      ${s.topic ? `<p class="hint">段落主题 · ${h(s.topic)}</p>` : ""}
      ${s.attention ? `<p class="error">${h(s.attention)}</p>` : ""}
    ` : '<p class="muted spaced">时间轴已播完。请在直播伴侣收播，再结束场次。</p>');
    const controls = running ? btn(s.automatic ? "暂停推进" : "恢复自动", "advance") +
      btn("下一段", "next", { disabled: s.index >= s.program.segments.length - 1 }) +
      (s.attention ? btn("重试本段", "retry-segment") : "") : "";
    setContent("director-controls", controls);
    setContent("jump-control", running
      ? btn("跳转到选中段落", "jump", { cls: "small", disabled: s.index === selectedTarget }) : "");
    const timeline = document.getElementById("run-segments");
    timeline.innerHTML = running ? s.program.segments.map((item, index) =>
      `<button type="button" class="segment-row run-row${index === selectedTarget ? " selected" : ""}"
        data-action="target" data-id="${index}" aria-pressed="${index === selectedTarget}"${index === s.index ? ' aria-current="step"' : ""}>
        <strong>${h(item.name)}</strong>${pill(index === s.index ? "正在播" : index === s.index + 1 ? "下一段" : index < s.index ? "已过" : "待播", index === s.index ? "good" : "")}
      </button>`).join("") : "";
    if (running && timeline.dataset.visit !== s.visit) {
      timeline.dataset.visit = s.visit;
      const currentRow = timeline.querySelector('[aria-current="step"]');
      if (currentRow) timeline.scrollTop = currentRow.offsetTop - timeline.clientHeight / 3;
    }
    const enabled = runtime.interactionEnabled();
    const accepts = enabled && runtime.canRespond();
    setContent("response-control", (account.demo ? pill("示例事件") : "") + (enabled && running ? btn(s.autoReplies ? "暂停自主回应" : "恢复自主回应",
      "auto-response", { cls: "small", disabled: !accepts }) : ""));
    drawEvents();
    drawProgress();
  }

  function prepare() {
    const setup = directorAppearance();
    if (!setup) throw new Error("请先保存有效的角色与节目");
    const { program, role, appearanceId } = setup;
    if (appearanceBusy(program.id)) throw new Error("请等待本场形象上传完成");
    const videos = roleVideos(data, role.id);
    const clips = [...programVideoIds(program)].map(id => videos.find(asset => asset.id === id));
    if (clips.includes(undefined)) throw new Error("节目使用了不可用的视频，请在节目编排中重新选择");
    const missing = clips.find(asset => !asset.description?.trim());
    if (missing) throw new Error(`请在素材库补充「${missing.name}」的视频描述`);
    const appearance = data.assets.find(asset => asset.id === appearanceId && asset.kind === "image");
    if (!appearance) throw new Error("请选择有效的本场形象");
    if (!runtime.prepare({ ...program, interaction: sessionPolicy(setup) }, role, [...clips, appearance], appearanceId)) {
      throw new Error("已有活动场次，请先结束该场");
    }
    openStage();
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

  async function roleAction(action, id) {
    if (action === "pick-library-image") {
      const images = data.assets.filter(asset => asset.kind === "image" && availableToRole(asset, draft.recordId));
      openModal("选择直播参考图", lookCards(images, draft.referenceId, "", "use-role-image") || '<p class="hint">暂无可用图片，请上传直播参考图。</p>');
      hydrateImages(modal);
    }
    if (action === "use-role-image") {
      draft.referenceId = id;
      dirty = true;
      closeModal();
      render();
    }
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
      const asset = [...data.assets, ...draft.pendingAssets].find(item => item.id === draft.voice && item.kind === "audio");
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
      setContent("trial-result", `<strong>角色试播</strong>${draft.trialSpeech.trim() ? `<br>台词　${h(draft.trialSpeech)}` : ""}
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
      const assets = roleVideos(data, draft.roleId);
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
    if (action === "launch-program") {
      if (runtime.active) {
        if (runtime.session.program.id !== draft.id) throw new Error("已有其他节目正在播出或准备，请先结束场次");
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
    if (action === "prepare-formal") prepare();
    if (action === "show-session-policy") showSessionPolicy();
    if (action === "open-stage") openStage();
    if (action === "check-sound" && s?.phase === "ready" && s.checks.source)
      sendStage({ from: "workbench", type: "speak", text: "你好，这是节目窗口的声音。", voice: s.role.voice });
    if (action === "pick-appearance") document.getElementById("director-appearance-file").click();
    if (action === "use-appearance") updateAppearance(directorAppearance(), id);
    if (action === "return-setup" && s.phase === "ready") {
      runtime.cancelPreparation();
      popup?.close();
    }
    if (action === "start" && runtime.canStart) {
      sendStage({ from: "workbench", type: "stop-speech" });
      runtime.start();
      rememberInteraction(s);
      if (account.demo) for (const input of [
        { type: "comment", viewer: "迟点睡", text: "刚下班，今天有点累。" },
        { type: "gift", viewer: "迟点睡", gift: "玫瑰", quantity: 2, unitDiamonds: 50 },
        { type: "entry", viewer: "晚归的猫", viewerLevel: 21 },
      ]) runtime.addEvent(input);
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
    if (action === "clear-live-direction") runtime.clearDirectorInstruction();
    if (action === "end" && window.confirm("确认已在直播伴侣收播，结束 PersonaFlow 场次？")) {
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
      if (action === "logout" && verifyAccountSwitch()) {
        signOut();
        switchAccount("");
        return;
      }
      if (route[0] === "role") await roleAction(action, id);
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
    if (form.id === "asset-form") {
      event.preventDefault();
      const submit = form.querySelector("[type=submit]");
      if (submit.disabled) return;
      submit.disabled = true;
      try { await saveLibraryAsset(form); }
      catch (error) { if (modal.contains(form)) notice(error.message); }
      finally { submit.disabled = false; }
      return;
    }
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
    if (event.target.id !== "live-direction-form") return;
    event.preventDefault();
    const input = document.getElementById("live-direction-text");
    try {
      runtime.setDirectorInstruction(input.value);
      input.value = "";
      input.focus();
    } catch (error) { notice(error.message); }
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
