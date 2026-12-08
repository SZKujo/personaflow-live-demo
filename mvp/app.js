(() => {
  "use strict";

  const {
    STAGE_CHANNEL, assetUrl, clone, clock, getDuration, getRole, giftModeLabels, html: h,
    importAsset, loadData, makeId, newCue, newSegment, saveData, segmentLabels, speak, connectStage,
  } = globalThis.PersonaFlowMvp;
  const { StageSurface } = globalThis.PersonaFlowMvp;
  const { Rehearsal, eventLabels } = globalThis.PersonaFlowMvp;
  const { btn, directorView, heading, pill, programEditor, programsList, refreshTimeline, roleEditor, rolesList } = globalThis.PersonaFlowMvp;

  const view = document.querySelector("#view");
  const modal = document.querySelector("#modal");
  const toast = document.querySelector("#toast");
  const channelKey = STAGE_CHANNEL + "-workbench";
  let channelName = STAGE_CHANNEL + "-" + makeId();
  try {
    channelName = sessionStorage.getItem(channelKey) || channelName;
    sessionStorage.setItem(channelKey, channelName);
  } catch {}
  let data = loadData();
  let route = [];
  let draft;
  let dirty = false;
  let segmentIndex = 0;
  let selectedTarget = 0;
  let filter = "all";
  let toastTimer;
  let surface;
  let popup;
  let modalMode = "";

  const runtime = new Rehearsal(
    () => {
      publishStage();
      if (route[0] === "director") drawDirector();
      if (modalMode === "preflight") showPreflight();
    },
    task => {
      if (task.speech) sendStage({ from: "workbench", type: "speak", text: task.speech, voice: runtime.session.role.voice });
    }
  );

  function notice(message) {
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3200);
  }

  function commit(next) {
    saveData(next);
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
      `<a href="#${section}">${section === "roles" ? "角色" : "节目"}</a>${label ? `<span>›</span><strong>${h(label)}</strong>` : ""}`;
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
    selectedTarget = runtime.session?.index ?? 0;
    filter = "all";
    const [page, id] = route;
    if (page === "role") {
      const record = data.roles.find(item => item.id === id);
      if (!record && id !== "new") return go("#roles");
      const saved = record?.versions.at(-1);
      draft = {
        name: saved?.name ?? "", persona: saved?.persona ?? "", voice: saved?.voice ?? "",
        referenceId: saved?.referenceId ?? (saved?.primary || saved?.references?.[0] || saved?.appearance || ""),
        appearance: saved?.appearance ?? "",
        recordId: record?.id, needsGeneration: false,
        trialSpeech: "今天过得怎么样？", trialAction: "保持坐姿，抬右手到肩旁，轻摆两下，再放回桌面。",
      };
    }
    if (page === "program") {
      const program = data.programs.find(item => item.id === id);
      if (!program && id !== "new") return go("#programs");
      draft = program ? clone(program) : { name: "", version: 0, roleVersionId: "", segments: [] };
    }
    if (page === "director" && !data.programs.some(item => item.id === id)) return go("#programs");
    render();
  }

  function render() {
    const [page, id] = route;
    switch (page) {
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
        view.innerHTML = programEditor(draft, segmentIndex, data);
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
      draft[el.dataset.program] = el.value;
      dirty = true;
    } else if (el.dataset.segment || el.dataset.policy || el.dataset.cue !== undefined) {
      const segment = draft.segments[segmentIndex];
      if (el.dataset.segment) segment[el.dataset.segment] = el.value;
      if (el.dataset.policy) segment.policy[el.dataset.policy] = el.checked;
      if (el.dataset.cue !== undefined) segment.cues[Number(el.dataset.cue)][el.dataset.part] = el.value;
      dirty = true;
      if (!el.dataset.part) refreshTimeline(document.querySelector("#timeline"), draft, segmentIndex, data.assets);
    }
  }
  view.addEventListener("input", readInput);
  view.addEventListener("change", event => {
    if (event.target.id === "image-file" && event.target.files[0]) setRoleImage(event.target.files[0]);
    if (event.target.id === "video-file" && event.target.files[0]) addVideo(event.target.files[0]);
  });

  function validateCue(speech, action) {
    if (!speech.trim() && !action.trim()) throw new Error("请填写台词或动作");
    if (/[【\[]动作[:：]/u.test(speech)) throw new Error("请把动作描述移到动作栏");
    if (/[【\[]台词[:：]/u.test(action)) throw new Error("请把角色要说的话填到台词栏");
  }

  async function setRoleImage(file) {
    const editing = draft;
    if (editing.uploading) return;
    editing.uploading = true;
    render();
    try {
      const asset = await importAsset(file, "image");
      if (draft !== editing) return;
      commit({ ...data, assets: [...data.assets, asset] });
      window.speechSynthesis?.cancel();
      editing.referenceId = asset.id;
      editing.needsGeneration = true;
      dirty = true;
    } catch (error) {
      if (draft === editing) notice(error.message);
    } finally {
      editing.uploading = false;
      if (draft === editing) render();
    }
  }

  async function addVideo(file) {
    const editing = draft;
    const segment = editing.segments[segmentIndex];
    try {
      const asset = await importAsset(file, "video");
      if (draft !== editing) return;
      if (!editing.segments.includes(segment)) return;
      commit({ ...data, assets: [...data.assets, asset] });
      segment.assetId = asset.id;
      dirty = true;
      render();
    } catch (error) { notice(error.message); }
  }

  function saveRole() {
    if (draft.recordId && !dirty) return notice("角色已保存");
    const { name, persona, voice, referenceId, appearance } = draft;
    if (!name.trim()) throw new Error("请输入角色名称");
    if (!persona.trim()) throw new Error("请填写人设");
    if (!voice) throw new Error("请选择音色");
    if (!referenceId) throw new Error("请上传一张设定图");
    if (draft.needsGeneration || !appearance) throw new Error("请先用当前设定图生成直播形象");
    const recordId = draft.recordId || makeId();
    const current = data.roles.find(record => record.id === recordId);
    const version = { id: makeId(), number: (current?.versions.length ?? 0) + 1, name: name.trim(),
      persona: persona.trim(), voice, referenceId, appearance };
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
    if (!draft.segments.length) throw new Error("请添加至少一个段落");
    for (const [index, segment] of draft.segments.entries()) {
      try {
        if (!segment.name.trim()) throw new Error("请输入段落名称");
        if (getDuration(segment, data.assets) === undefined) throw new Error(segment.type === "live" ? "请输入 00:01 至 60:00 的有效时长" : "请选择可播放的视频");
        if (segment.type === "live") {
          if (!segment.cues.length) throw new Error("请添加至少一个剧本条目");
          for (const cue of segment.cues) validateCue(cue.speech, cue.action);
        }
      } catch (error) {
        segmentIndex = index;
        render();
        throw error;
      }
    }
    const saved = { ...clone(draft), id: draft.id || makeId(), name: draft.name.trim(), version: draft.version + 1 };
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
    modal.innerHTML = `<div class="panel-header between"><h2>${h(titleText)}</h2>${btn("关闭", "close-modal", { cls: "ghost small" })}</div>
      <div class="modal-body">${body}</div>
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

  function editPolicy(segment) {
    const p = segment.policy;
    openModal("编辑互动策略", `<p class="hint spaced">${h(segment.name || "当前段落")}</p>
      <label class="field-label" for="preferred">优先回应</label><textarea id="preferred" maxlength="500" class="spaced">${h(p.preferred)}</textarea>
      <label class="field-label" for="skip">跳过情形</label><textarea id="skip" maxlength="500" class="spaced">${h(p.skip)}</textarea>
      <label class="field-label" for="gift-mode">礼物反馈</label>
      <select id="gift-mode">${Object.entries(giftModeLabels).map(([key, label]) => `<option value="${key}"${key === p.giftMode ? " selected" : ""}>${label}</option>`).join("")}</select>
      <small class="hint spaced">具体台词和动作由模型按人设、本段内容和送礼事件生成。</small>
      <label class="field-label" for="action-style">动作风格与约束</label><textarea id="action-style" maxlength="500">${h(p.style)}</textarea>`,
      btn("取消", "close-modal") + btn("应用", "apply-policy", { cls: "primary" }));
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
    return {
      type: playingVideo ? segment.type : "live",
      asset: data.assets.find(asset => asset.id === (playingVideo ? segment.assetId : s.role.appearance)),
      visit: s.visit,
      elapsed: runtime.elapsed,
      finished: s.clipEnded,
      text: s.task?.speech,
    };
  }

  function publishStage() {
    const snapshot = stageSnapshot();
    sendStage({ from: "workbench", type: "source", snapshot });
  }

  const sendStage = connectStage(channelName, () => popup, message => {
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
  });

  function openStage() {
    if (popup && !popup.closed) {
      popup.focus();
      publishStage();
      return;
    }
    const url = new URL("stage.html", location.href);
    url.searchParams.set("channel", channelName);
    url.hash = "";
    popup = window.open(url, channelName, "popup,width=410,height=730");
    if (!popup) notice("请允许弹出窗口后重试");
  }

  const setContent = (id, value) => { document.getElementById(id).innerHTML = value; };

  function showPreflight() {
    if (!runtime.active) return;
    const s = runtime.session;
    const { checks } = s;
    const row = (label, control) => `<div class="between check-row"><span>${label}</span>${control}</div>`;
    const confirm = (id, label, disabled = false) =>
      btn(checks[id] ? "已确认 · 撤销" : label, "toggle-check", { id, cls: "small", disabled });
    const local = row("节目与素材", pill("形象与节目已锁定", "good")) +
      row("节目窗口", checks.source ? pill("已就绪", "good") : btn("打开节目窗口", "open-stage", { cls: "small" }));
    if (s.mode === "rehearsal") {
      openModal("播前检查", local, btn("关闭检查", "close-modal"), "preflight");
      return;
    }

    const capture = row("直播伴侣采集预览", confirm("audio", "确认预览有画有声", !checks.source));
    const online = checks.live
      ? row("抖音观众端画面与声音", confirm("audience", "确认观众端音画", !checks.source || !checks.audio)) +
        row("本场评论与礼物接收", runtime.needsInteraction
          ? confirm("interaction", "确认互动接收") : pill("本场未启用互动"))
      : row("观众端音画与本场互动", pill("待直播伴侣开播", "pending"));
    const liveButton = s.phase === "ready" ? btn(checks.live ? "撤销开播确认" : "模拟已在伴侣开播", "toggle-check",
      { id: "live", cls: "small", disabled: !checks.live && !runtime.canMarkLive }) : "";
    openModal("正式场次准备", `
      <p class="hint">演示中，开播和核验由按钮模拟。</p>
      <section class="check-section">
        <h3>播前检查</h3>
        ${local}${capture}
        <p class="hint">在直播伴侣预览节目窗口和声音。采集就绪后，在直播伴侣开播，保持节目窗口的预备画面。</p>
      </section>
      <section class="check-section">
        <div class="between"><h3>开播后核验</h3>${liveButton}</div>
        ${online}
        ${checks.live ? '<p class="hint">进入本场抖音直播间核对音画，验证已启用的评论或礼物能进入导播台。</p>' : ""}
      </section>`,
      btn("关闭检查", "close-modal") +
        (s.phase === "ready" ? btn("开始节目", "start", { cls: "primary", disabled: !runtime.canStart }) : ""), "preflight");
  }

  function drawProgress() {
    const s = runtime.session;
    if (!s || s.program.id !== route[1] || !document.getElementById("elapsed")) return;
    const segment = runtime.segment;
    document.getElementById("elapsed").textContent = clock(runtime.elapsed);
    document.getElementById("limit-note").hidden = !(s.phase === "running" && s.automatic && segment.type === "live" &&
      runtime.atLimit && s.cursor < segment.cues.length);
    document.getElementById("overtime").textContent = `超计划 ${clock(runtime.elapsed - segment.seconds)}`;
    document.getElementById("progress-bar").style.width = `${Math.min(runtime.elapsed / (segment.seconds || 1), 1) * 100}%`;
  }

  function drawEvents() {
    const s = runtime.session;
    const events = s.events.filter(event => filter === "all" || event.type === filter);
    setContent("events", events.map(event => {
      const label = event.type === "gift" ? `送出 ${h(event.gift)} × ${event.quantity}` : h(event.text);
      const reviewable = ["manual", "waiting"].includes(event.status);
      const canRespond = reviewable && runtime.canRespond(event.type);
      const status = pill(eventLabels[event.status], event.status === "completed" ? "good" : reviewable ? "pending" : "");
      const eventTime = new Date(event.createdAt).toLocaleTimeString("zh-CN", { hour12: false });
      return `<article class="message">
        <div class="between"><span><small class="code-time">${h(eventTime)} </small><strong>${h(event.viewer)}</strong></span>${status}</div>
        <p>${label}</p>
        ${event.reply?.speech ? `<p><small>台词</small>　${h(event.reply.speech)}</p>` : ""}
        ${event.reply?.action ? `<p><small>动作</small>　${h(event.reply.action)}</p>` : ""}
        ${reviewable ? `<div class="buttons">
          ${btn("指定回应", "respond", { id: event.id, cls: "small", disabled: !canRespond })}
          ${btn(event.status === "manual" ? "跳过" : "撤销", event.status === "manual" ? "ignore" : "cancel-reply", { id: event.id, cls: "small ghost" })}
        </div>` : ""}
      </article>`;
    }).join("") || '<p class="empty">暂无互动，使用下方工具模拟评论或礼物。</p>');
    document.querySelectorAll('[data-action="filter"]').forEach(button =>
      button.setAttribute("aria-pressed", String(button.dataset.id === filter)));
  }

  function drawDirector() {
    if (!surface || !document.getElementById("session-summary")) return;
    const s = runtime.session;
    const current = s?.program.id === route[1] ? s : null;
    if (!current) {
      setContent("session-summary", pill("待创建场次"));
      setContent("progress", '<p class="muted spaced">选择一种场次，准备好节目窗口后开始。</p>');
      setContent("director-controls", btn("进入彩排", "prepare-rehearsal", { cls: "primary" }) + btn("准备正式场次", "prepare-formal"));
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
    setContent("source-badge", pill(running ? segmentLabels[segment.type] : s.phase === "ended" ? "已关闭" : "待机"));
    setContent("preview-caption", s.task ?
      `<div class="stack">${s.task.speech ? `<small>台词　${h(s.task.speech)}</small>` : ""}${s.task.action ? `<small>动作　${h(s.task.action)}</small>` : ""}</div>` :
      `<small>${h(segment?.name || "等待节目")}${s.clipEnded && s.phase === "running" ? " · 已播完，等待切换" : ""}</small>`);
    setContent("advance-badge", pill(running ? (s.automatic ? "自动推进" : "手动推进") : phases[s.phase], running ? "good" : ""));
    setContent("progress", running ? `<h2>${h(segment.name)}</h2>
      <div class="between"><small class="code-time"><span id="elapsed">00:00</span> / ${clock(segment.seconds)}</small><small>实际 / 计划</small></div>
      <div class="time-track" aria-hidden="true"><i id="progress-bar"></i></div>
      <div id="limit-note" hidden>${pill("剧本继续演绎", "pending")} <small id="overtime" class="code-time"></small></div>
      ${segment.type === "live" ? `<p class="hint">${Math.min(s.cursor, segment.cues.length)} / ${segment.cues.length} 条已完成</p>` : ""}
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
      controls = btn("开始节目", "start", { cls: "primary", disabled: !runtime.canStart }) + checkButton;
    } else if (s.phase === "awaiting_stop") {
      controls = btn("结束场次", "end", { cls: "danger" });
    } else {
      controls = btn("再次彩排", "prepare-rehearsal", { cls: "primary" }) + btn("准备正式场次", "prepare-formal");
    }
    setContent("director-controls", controls);
    setContent("run-segments", running ? s.program.segments.map((item, index) =>
      `<button type="button" class="segment-row run-row${index === selectedTarget ? " selected" : ""}"
        data-action="target" data-id="${index}" aria-pressed="${index === selectedTarget}">
        <strong>${h(item.name)}</strong>${pill(index === s.index ? "正在播" : index === s.index + 1 ? "下一段" : index < s.index ? "已过" : "待播", index === s.index ? "good" : "")}
      </button>`).join("") +
      btn("跳转到选中段落", "jump", { disabled: s.index === selectedTarget }) : "");
    document.querySelector("#test-event").hidden = s.phase === "ended";
    const enabled = segment?.type === "live" && (segment.policy.comments || segment.policy.gifts);
    const accepts = runtime.canRespond("comment") || runtime.canRespond("gift");
    setContent("response-control", enabled && running ? btn(s.autoReplies ? "暂停自主回应" : "恢复自主回应",
      "auto-response", { cls: "small", disabled: !accepts }) : "");
    setContent("interaction-status", accepts ? h(s.autoReplies ? "按本段策略模拟自主回应" : "自主回应暂停，事件仍可查看") :
      h(running && runtime.atLimit && segment.type === "live" ? "已到计划时长 · 新互动仅展示" : "新互动仅展示"));
    drawEvents();
    drawProgress();
  }

  function prepare(mode) {
    const program = data.programs.find(item => item.id === route[1]);
    const role = getRole(data, program?.roleVersionId);
    if (!program || !role) throw new Error("请先保存有效的角色与节目");
    if (!runtime.prepare(program, role, data.assets, mode)) throw new Error("已有活动场次，请先结束该场");
    showPreflight();
  }

  function transition(index) {
    const s = runtime.session;
    if (!s || s.phase !== "running" || index === s.index) return;
    const segment = runtime.segment;
    const unfinished = segment.type === "live" ? s.cursor < segment.cues.length || !!s.task : !s.clipEnded;
    if (unfinished && !window.confirm(`提前结束「${segment.name}」，切换至「${s.program.segments[index].name}」？`)) return;
    sendStage({ from: "workbench", type: "stop-speech" });
    runtime.jump(index);
    selectedTarget = index;
    drawDirector();
  }

  function roleAction(action) {
    if (action === "pick-image") document.getElementById("image-file").click();
    if (action === "remove-image") {
      window.speechSynthesis?.cancel();
      draft.referenceId = "";
      draft.appearance = "";
      draft.needsGeneration = false;
      dirty = true;
      render();
    }
    if (action === "generate-appearance") {
      if (!draft.referenceId) return;
      window.speechSynthesis?.cancel();
      draft.appearance = draft.referenceId;
      draft.needsGeneration = false;
      dirty = true;
      render();
      notice("已生成彩排示例形象");
    }
    if (action === "try-voice") {
      if (!draft.voice) throw new Error("请先选择音色");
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
    if (["cue-add", "cue-up", "cue-down", "cue-remove"].includes(action) && segment?.type === "live") {
      if (action === "cue-add") segment.cues.push(newCue());
      else if (action === "cue-remove") segment.cues.splice(Number(id), 1);
      else swap(segment.cues, Number(id), action === "cue-up" ? -1 : 1);
      dirty = true;
      render();
      if (action === "cue-add") document.getElementById(`speech-${segment.cues.length - 1}`)?.focus();
    }
    if (action === "edit-policy") editPolicy(segment);
    if (action === "apply-policy") {
      Object.assign(segment.policy, {
        preferred: modal.querySelector("#preferred").value,
        skip: modal.querySelector("#skip").value,
        giftMode: modal.querySelector("#gift-mode").value,
        style: modal.querySelector("#action-style").value,
      });
      closeModal();
      dirty = true;
      render();
    }
    if (action === "choose-clip") openModal("选择已有视频", `<div class="stack">${data.assets.filter(asset => asset.kind === "video").map(asset =>
      btn(`${h(asset.name)} · ${clock(asset.duration)}`, "use-clip", { id: asset.id })).join("")}</div>`);
    if (action === "use-clip") {
      segment.assetId = id;
      closeModal();
      dirty = true;
      render();
    }
    if (action === "pick-video") document.getElementById("video-file").click();
    if (action === "preview-clip") {
      const src = await assetUrl(data.assets.find(asset => asset.id === segment.assetId));
      openModal("预制视频预览", `<video class="asset-preview" src="${h(src)}" controls autoplay playsinline></video>`);
    }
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
      const role = getRole(data, saved.roleVersionId);
      runtime.prepare(saved, role, data.assets, "rehearsal");
      go(`#director/${saved.id}`);
    }
  }

  function directorAction(action, id) {
    const s = runtime.session;
    if (action === "prepare-rehearsal") prepare("rehearsal");
    if (action === "prepare-formal") prepare("formal");
    if (action === "preflight") showPreflight();
    if (action === "open-stage") openStage();
    if (action === "toggle-check") runtime.check(id, !s.checks[id]);
    if (action === "start" && runtime.canStart) {
      closeModal();
      runtime.start();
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
    if (["respond", "ignore", "cancel-reply"].includes(action)) runtime.review(id, action);
    if (action === "test-gift") runtime.addEvent({ type: "gift", viewer: "夜色渐深", gift: "小心心", quantity: 1 });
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
      if (route[0] === "role") roleAction(action);
      if (route[0] === "program") await programAction(action, id);
      if (route[0] === "director") directorAction(action, id);
    } catch (error) { notice(error.message); }
  });

  view.addEventListener("submit", event => {
    if (event.target.id !== "test-event") return;
    event.preventDefault();
    const field = document.getElementById("comment");
    if (!field.value.trim()) return notice("请先填写一条测试评论");
    runtime.addEvent({ type: "comment", viewer: "迟点睡", text: field.value.trim() });
    field.value = "";
  });

  window.addEventListener("hashchange", navigate);
  window.addEventListener("beforeunload", event => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = "";
    }
  });

  setInterval(() => {
    runtime.tick();
    if (route[0] === "director") drawProgress();
  }, 200);
  navigate();
  sendStage({ from: "workbench", type: "ping" });
})();
