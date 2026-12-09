(() => {
  "use strict";

  const STORE_KEY = "personaflow-mvp-v1";
  const SESSION_KEY = "personaflow-mvp-rehearsal-v1";
  const STAGE_CHANNEL = "personaflow-mvp-stage-v1";
  const STAGE_SIZE = { width: 405, height: 720 };

  const makeId = () => crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join("-");
  const clone = value => structuredClone(value);

  const html = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char]));

  const clock = seconds => {
    const time = Math.max(0, Math.floor(seconds));
    return [Math.floor(time / 60), time % 60].map(part => String(part).padStart(2, "0")).join(":");
  };

  const voices = [
    { id: "warm", name: "温柔女声", pitch: 1.07 },
    { id: "calm", name: "沉稳男声", pitch: 0.83 },
  ];

  const segmentLabels = { live: "剧本演绎", transition: "预制转场", video: "预制节目" };
  const eventTypes = { gift: "礼物", like: "点赞累计通知", follow: "关注", entry: "进场", comment: "评论／弹幕" };
  const triggerUsesCount = type => type === "gift";
  const keywordTerms = (value = "") => value.split(/[、，,\n]/).map(term => term.trim()).filter(Boolean);

  function newRule(type = "gift", mode = "model") {
    return { id: makeId(), type, mode, enabled: true, match: "", ...(triggerUsesCount(type) ? { threshold: 1 } : {}),
      cooldown: 10, instruction: "", speech: "", action: "", assetId: "" };
  }

  function newInteraction() {
    return {
      name: "", skip: "广告、隐私",
      rules: [
        { ...newRule("comment"), instruction: "接住观众的感受，提出一个具体的小问题。" },
        { ...newRule("gift"), instruction: "自然致谢后继续原话题。" },
        { ...newRule("like"), instruction: "向收到累计点赞通知的观众致谢。" },
        { ...newRule("follow"), instruction: "自然感谢这位新关注的观众。" },
        { ...newRule("entry"), instruction: "自然欢迎新来的观众。" },
      ],
    };
  }

  function migrateSegments(segments) {
    return segments.flatMap(segment => {
      if (segment.type !== "live" || segment.scriptMode) return [segment];
      const groups = [];
      for (const cue of segment.cues) {
        if (cue.type === "topic") groups.push({ scriptMode: "topic", topic: cue.topic, cues: [] });
        else if (groups.at(-1)?.scriptMode === "fixed") groups.at(-1).cues.push(cue);
        else groups.push({ scriptMode: "fixed", topic: "", cues: [cue] });
      }
      if (!groups.length) groups.push({ scriptMode: "fixed", topic: "", cues: [] });
      const seconds = getDuration(segment, []) ?? 120;
      return groups.map((group, index) => ({
        ...segment, ...group, globalInteraction: true, menuEnabled: Boolean(segment.menuId),
        id: index ? `${segment.id}-part-${index + 1}` : segment.id,
        name: groups.length > 1 ? `${segment.name} · ${index + 1}` : segment.name,
        duration: groups.length > 1
          ? clock(Math.max(1, Math.floor(seconds * (index + 1) / groups.length) - Math.floor(seconds * index / groups.length)))
          : segment.duration,
      }));
    });
  }

  function normalizeProgram(program, keepSegments = false) {
    const segments = keepSegments ? program.segments : migrateSegments(program.segments);
    if (program.interaction && program.menus) {
      return { ...program, segments, interaction: normalizeInteraction(program.interaction) };
    }
    const policies = program.segments.filter(item => item.type === "live" && item.policy).map(item => item.policy);
    const first = policies.find(policy => policy.comments || policy.gifts) ?? {};
    const rules = [];
    if (policies.some(policy => policy.comments)) rules.push(newRule("comment"));
    if (policies.some(policy => policy.gifts)) rules.push({ ...newRule("gift"), replyMode: first.giftMode });
    return { ...program, segments, interaction: { name: "", skip: first.skip ?? "", rules }, menus: [] };
  }

  function normalizeInteraction({ name = "", skip = "", rules = [] }) {
    return { name, skip, rules };
  }

  function newCue(speech = "", action = "") {
    return { id: makeId(), speech, action };
  }

  function newSegment(type = "live") {
    return {
      id: makeId(), type, name: "", duration: type === "live" ? "02:00" : "",
      scriptMode: "fixed", topic: "", globalInteraction: true,
      cues: type === "live" ? [newCue()] : [], menuEnabled: false, menuId: "", assetId: "",
    };
  }

  const sampleAssets = [
    { id: "jiaxin-front", name: "嘉欣-正面.jpg", kind: "image", roleIds: ["jiaxin"], src: "../assets/jiaxin.jpg" },
    { id: "ache-front", name: "阿澈-形象.jpg", kind: "image", roleIds: ["ache"], src: "../assets/ache.jpg" },
    { id: "transition", name: "才艺过门", kind: "video", src: "assets/transition.mp4", duration: 2, description: "才艺开始前的短转场。", roleIds: ["jiaxin"] },
    { id: "short-program", name: "预制节目 · 测试音", kind: "video", src: "assets/program.mp4", duration: 3, description: "三秒测试音片段，用于检查节目声音。", roleIds: ["jiaxin"] },
    { id: "dance", name: "嘉欣舞蹈", kind: "video", src: "../assets/jiaxin-talent.mp4", duration: 30.8, description: "嘉欣离开聊天坐席，展示一段站姿舞蹈。", roleIds: ["jiaxin"] },
  ];

  function seed(example) {
    if (!example) return { assets: [], roles: [], programs: [] };
    const roles = [
      { id: "jiaxin", name: "嘉欣", voice: "warm",
        persona: "陪伴型夜聊主播。说话像朋友聊天，先听懂对方的话，再接一个具体的小问题。",
        referenceId: "jiaxin-front",
      },
      { id: "ache", name: "阿澈", voice: "calm",
        persona: "爱弹吉他的深夜电台主持人，语气平和，愿意听别人讲生活里的小事。",
        referenceId: "ache-front",
      },
    ];
    const opening = {
      ...newSegment(), id: "opening", name: "开场聊聊", duration: "00:30", menuEnabled: true, menuId: "night-menu",
      cues: [
        newCue("晚上好，欢迎来到深夜聊聊。今天发生了什么小事，让你现在想起来还会笑一下？",
          "保持坐姿，抬起右手朝镜头轻挥两下，再把手放回桌面。"),
        newCue("不着急回答。你慢慢想，我先给大家留几秒钟，让下班路上的人也能赶上。"),
      ],
    };
    return {
      assets: sampleAssets,
      roles,
      programs: [{
        id: "night-talk", version: 1, name: "深夜聊聊", roleId: "jiaxin",
        interaction: newInteraction(),
        menus: [{ id: "night-menu", name: "深夜聊聊 · 互动节目单", rules: [
          { ...newRule("gift", "fixed"), title: "比心", match: "小星星", speech: "谢谢你送的小星星，送你一个比心。", action: "双手在胸前比心，停留一秒。" },
          { ...newRule("like", "fixed"), title: "挥手", action: "抬右手向镜头轻挥两下。" },
          { ...newRule("comment", "fixed"), title: "晚安问候", match: "晚安", speech: "晚安，今晚早点休息。" },
        ] }],
        segments: [
          opening,
          { ...newSegment("transition"), id: "cutaway", name: "才艺过门", assetId: "transition" },
          { ...newSegment("video"), id: "talent", name: "嘉欣舞蹈", assetId: "dance" },
          { ...newSegment(), id: "return", name: "聊聊近况", duration: "00:15", scriptMode: "topic",
            topic: "忙了一天后，你会用哪件小事让自己放松下来？", cues: [] },
        ],
      }],
    };
  }

  function accountKey(key, accountId) {
    return accountId ? `${key}:${accountId}` : key;
  }

  function loadData(accountId) {
    try {
      const saved = JSON.parse(localStorage.getItem(accountKey(STORE_KEY, accountId)));
      if (saved?.roles && saved?.programs && saved?.assets) {
        return migrateData(saved);
      }
    } catch {}
    return seed(!accountId);
  }

  function saveData(data, accountId) {
    localStorage.setItem(accountKey(STORE_KEY, accountId), JSON.stringify(data));
  }

  function getRole(data, roleId) {
    return data.roles.find(role => role.id === roleId);
  }

  function programVideoIds(program) {
    return new Set([...program.segments.map(segment => segment.assetId),
      ...program.menus.flatMap(menu => menu.rules.map(rule => rule.assetId))].filter(Boolean));
  }

  function migrateData(data) {
    const owners = new Map();
    const oldRoleIds = new Map();
    const bind = (assetId, roleId) => {
      if (!assetId || !roleId) return;
      if (!owners.has(assetId)) owners.set(assetId, new Set());
      owners.get(assetId).add(roleId);
    };
    const roles = data.roles.map(record => {
      if (!record.versions) return record;
      for (const version of record.versions) {
        oldRoleIds.set(version.id, record.id);
        bind(roleReferenceId(version), record.id);
      }
      const { name, persona, voice, customVoiceId, ...source } = record.versions.at(-1);
      return { id: record.id, name, persona, voice, customVoiceId, referenceId: roleReferenceId(source) };
    });
    const programs = data.programs.map(({ roleVersionId, ...program }) => {
      const roleId = program.roleId ?? oldRoleIds.get(roleVersionId) ?? "";
      for (const assetId of programVideoIds(normalizeProgram(program))) bind(assetId, roleId);
      return normalizeProgram({ ...program, roleId });
    });
    const assets = data.assets.map(({ roleAppearance, ...asset }) => {
      if (asset.kind === "audio") return asset;
      const sample = sampleAssets.find(item => item.id === asset.id);
      const roleIds = asset.roleIds ?? [...new Set([...(owners.get(asset.id) ?? []),
        ...(sample?.roleIds ?? []), ...(roleAppearance ? [roleAppearance] : [])])];
      return { ...asset, roleIds, ...(asset.kind === "video" ? { description: asset.description ?? sample?.description ?? "" } : {}) };
    });
    const interactionHistory = data.interactionHistory?.map(item => ({
      ...item, interaction: normalizeInteraction(item.interaction),
    })) ?? [];
    return { ...data, roles, programs, assets, interactionHistory };
  }

  function availableToRole(asset, roleId) {
    return !asset.roleIds?.length || asset.roleIds.includes(roleId);
  }

  function roleVideos(data, roleId) {
    return roleId ? data.assets.filter(asset => asset.kind === "video" && availableToRole(asset, roleId)) : [];
  }

  function roleReferenceId(role) {
    return role?.referenceId ?? (role?.primary || role?.references?.[0] || role?.appearance || "");
  }

  function getDuration(segment, assets) {
    if (segment.type !== "live") return assets.find(asset => asset.id === segment.assetId)?.duration;
    const match = /^(\d{1,2}):([0-5]\d)$/.exec(segment.duration);
    if (!match) return undefined;
    const seconds = Number(match[1]) * 60 + Number(match[2]);
    return seconds >= 1 && seconds <= 3600 ? seconds : undefined;
  }

  let database;
  function openAssets() {
    if (!database) {
      database = new Promise((resolve, reject) => {
        const request = indexedDB.open("personaflow-mvp-media", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("files");
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => {
          database = undefined;
          reject(request.error);
        };
      });
    }
    return database;
  }

  const objectUrls = new Map();
  async function assetUrl(asset) {
    if (!asset) return "";
    if (asset.src) return asset.src;
    if (!objectUrls.has(asset.id)) {
      const db = await openAssets();
      const file = await new Promise((resolve, reject) => {
        const request = db.transaction("files").objectStore("files").get(asset.id);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      if (!file) throw new Error("素材已丢失，请重新上传");
      if (!objectUrls.has(asset.id)) objectUrls.set(asset.id, URL.createObjectURL(file));
    }
    return objectUrls.get(asset.id);
  }

  async function inspectMedia(file, kind) {
    const player = document.createElement(kind);
    const label = kind === "video" ? "视频" : "音频";
    const url = URL.createObjectURL(file);
    try {
      const duration = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`读取${label}超时`)), 8000);
        player.onloadedmetadata = () => {
          clearTimeout(timer);
          if (!Number.isFinite(player.duration) || player.duration <= 0) reject(new Error(`${label}时长无效`));
          else if (kind === "video" && player.videoWidth * 16 !== player.videoHeight * 9) reject(new Error("请上传 9:16 竖屏视频"));
          else resolve(player.duration);
        };
        player.onerror = () => {
          clearTimeout(timer);
          reject(new Error(`无法读取此${label}`));
        };
        player.preload = "metadata";
        player.src = url;
      });
      return duration;
    } finally {
      player.removeAttribute("src");
      URL.revokeObjectURL(url);
    }
  }

  async function inspectAudio(file) {
    const extension = file.name.toLowerCase().split(".").at(-1);
    if (!["wav", "mp3", "m4a"].includes(extension)) throw new Error("请选择 16-bit WAV、MP3 或 M4A 音频");
    const header = new DataView(await file.slice(0, 12).arrayBuffer());
    if (header.byteLength < 12) throw new Error("无法读取此音频");
    if (extension === "wav") {
      const bytes = new DataView(await file.arrayBuffer());
      if (bytes.getUint32(0) !== 0x52494646 || bytes.getUint32(8) !== 0x57415645) throw new Error("无法读取此 WAV 音频");
      let offset = 12;
      while (offset + 8 <= bytes.byteLength && bytes.getUint32(offset) !== 0x666d7420) {
        const size = bytes.getUint32(offset + 4, true);
        offset += 8 + size + (size % 2);
      }
      if (offset + 24 > bytes.byteLength || bytes.getUint16(offset + 22, true) !== 16) throw new Error("请上传 16-bit WAV 音频");
    }
    if (extension === "m4a" && header.getUint32(4) !== 0x66747970) throw new Error("无法读取此 M4A 音频");
    if (extension === "mp3" && header.getUint32(0) >>> 8 !== 0x494433 && (header.getUint16(0) & 0xffe0) !== 0xffe0) throw new Error("无法读取此 MP3 音频");
    const duration = await inspectMedia(file, "audio");
    if (duration > 60) throw new Error("音频最长 60 秒");
    return duration;
  }

  async function importAsset(file, kind) {
    const image = kind === "image";
    if (image && !["image/jpeg", "image/png"].includes(file.type)) throw new Error("请选择 JPG 或 PNG 图片");
    if (kind === "video" && file.type !== "video/mp4") throw new Error("请选择 MP4 视频");
    const limit = kind === "video" ? 80 : 10;
    if (file.size > limit * 1024 * 1024 || (kind === "audio" && file.size === limit * 1024 * 1024))
      throw new Error(kind === "audio" ? "音频文件须小于 10 MB" : `素材超过 ${limit} MB`);
    let duration;
    if (image) {
      const bitmap = await createImageBitmap(file).catch(() => { throw new Error("图片无法解码"); });
      const { width, height } = bitmap;
      bitmap.close();
      if (width * 16 !== height * 9) throw new Error(`图片须为 9:16，当前为 ${width} × ${height}`);
    } else if (kind === "audio") {
      duration = await inspectAudio(file);
    } else {
      duration = await inspectMedia(file, "video");
    }
    const asset = { id: makeId(), name: file.name, kind, duration };
    const db = await openAssets();
    await new Promise((resolve, reject) => {
      const transaction = db.transaction("files", "readwrite");
      transaction.objectStore("files").put(file, asset.id);
      transaction.oncomplete = resolve;
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error ?? new Error("保存素材失败"));
    });
    return asset;
  }

  function speak(text, voiceId) {
    if (!text || !("speechSynthesis" in window)) return;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "zh-CN";
    utterance.pitch = voices.find(voice => voice.id === voiceId)?.pitch ?? 1;
    speechSynthesis.cancel();
    speechSynthesis.speak(utterance);
  }

  function connectStage(name, getPeer, onMessage) {
    if (location.protocol !== "file:" && typeof BroadcastChannel === "function") {
      const channel = new BroadcastChannel(name);
      channel.addEventListener("message", ({ data }) => onMessage(data));
      return message => channel.postMessage(message);
    }

    // Local files have opaque origins, so verify the peer window and channel on receipt.
    const targetOrigin = location.protocol === "file:" ? "*" : location.origin;
    window.addEventListener("message", event => {
      const peer = getPeer();
      if (peer && event.source === peer && (targetOrigin === "*" || event.origin === targetOrigin)
        && event.data?.channel === name) onMessage(event.data);
    });
    return message => getPeer()?.postMessage({ ...message, channel: name }, targetOrigin);
  }

  globalThis.PersonaFlowMvp = {
    SESSION_KEY, STAGE_CHANNEL, STAGE_SIZE, makeId, clone, html, clock, voices, segmentLabels, eventTypes, triggerUsesCount, keywordTerms, newRule, newInteraction,
    newCue, newSegment, normalizeProgram, accountKey, loadData, saveData, getRole, availableToRole, roleReferenceId, roleVideos, programVideoIds,
    getDuration, assetUrl, importAsset, speak, connectStage,
  };
})();
