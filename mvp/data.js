(() => {
  "use strict";

  const STORE_KEY = "personaflow-mvp-v1";
  const SESSION_KEY = "personaflow-mvp-rehearsal-v1";
  const STAGE_CHANNEL = "personaflow-mvp-stage-v1";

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
  const giftModeLabels = { speech: "台词", action: "动作", both: "台词与动作" };

  function newPolicy() {
    return {
      comments: false,
      gifts: false,
      preferred: "优先回应与本段相关的提问或日常分享。",
      skip: "重复刷屏或涉及他人隐私。",
      giftMode: "both",
      style: "保持当前镜头和坐姿，动作自然，避免遮住脸。",
    };
  }

  function newCue(speech = "", action = "") {
    return { id: makeId(), speech, action };
  }

  function newSegment(type = "live") {
    return {
      id: makeId(), type, name: "", duration: type === "live" ? "02:00" : "",
      cues: type === "live" ? [newCue()] : [], policy: newPolicy(), assetId: "",
    };
  }

  const sampleAssets = [
    { id: "jiaxin-front", name: "嘉欣-正面.jpg", kind: "image", src: "../assets/jiaxin.jpg" },
    { id: "ache-front", name: "阿澈-形象.jpg", kind: "image", src: "../assets/ache.jpg" },
    { id: "transition", name: "才艺过门", kind: "video", src: "assets/transition.mp4", duration: 2 },
    { id: "short-program", name: "预制节目 · 测试音", kind: "video", src: "assets/program.mp4", duration: 3 },
    { id: "dance", name: "嘉欣舞蹈", kind: "video", src: "../assets/jiaxin-talent.mp4", duration: 30.8 },
  ];

  function seed() {
    const roles = [
      { id: "jiaxin", versions: [{
        id: "jiaxin-v1", number: 1, name: "嘉欣", voice: "warm",
        persona: "陪伴型夜聊主播。说话像朋友聊天，先听懂对方的话，再接一个具体的小问题。",
        referenceId: "jiaxin-front", appearance: "jiaxin-front",
      }] },
      { id: "ache", versions: [{
        id: "ache-v1", number: 1, name: "阿澈", voice: "calm",
        persona: "爱弹吉他的深夜电台主持人，语气平和，愿意听别人讲生活里的小事。",
        referenceId: "ache-front", appearance: "ache-front",
      }] },
    ];
    const opening = {
      ...newSegment(), id: "opening", name: "开场聊聊", duration: "00:12",
      policy: { ...newPolicy(), comments: true, gifts: true },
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
        id: "night-talk", version: 1, name: "深夜聊聊", roleVersionId: "jiaxin-v1",
        segments: [
          opening,
          { ...newSegment("transition"), id: "cutaway", name: "才艺过门", assetId: "transition" },
          { ...newSegment("video"), id: "talent", name: "嘉欣舞蹈", assetId: "dance" },
          { ...newSegment(), id: "return", name: "聊聊近况", duration: "00:15",
            policy: { ...newPolicy(), comments: true, gifts: true },
            cues: [newCue("欢迎回来。刚才那段看完了，我们继续聊今天过得怎么样。")] },
        ],
      }],
    };
  }

  function loadData() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY));
      if (saved?.roles && saved?.programs && saved?.assets) return saved;
    } catch {}
    return seed();
  }

  function saveData(data) {
    localStorage.setItem(STORE_KEY, JSON.stringify(data));
  }

  function getRole(data, versionId) {
    return data.roles.flatMap(record => record.versions).find(version => version.id === versionId);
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

  async function inspectVideo(file) {
    const player = document.createElement("video");
    const url = URL.createObjectURL(file);
    try {
      const duration = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("读取视频超时")), 8000);
        player.onloadedmetadata = () => {
          clearTimeout(timer);
          if (!Number.isFinite(player.duration) || player.duration <= 0) reject(new Error("视频时长无效"));
          else if (Math.abs(player.videoWidth / player.videoHeight - 9 / 16) > 0.02) reject(new Error("请上传 9:16 竖屏视频"));
          else resolve(player.duration);
        };
        player.onerror = () => {
          clearTimeout(timer);
          reject(new Error("无法读取此视频"));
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

  async function importAsset(file, kind) {
    const image = kind === "image";
    const allowed = image ? ["image/jpeg", "image/png"] : ["video/mp4"];
    if (!allowed.includes(file.type)) throw new Error(image ? "请选择 JPG 或 PNG 图片" : "请选择 MP4 视频");
    const limit = image ? 10 : 80;
    if (file.size > limit * 1024 * 1024) throw new Error(`素材超过 ${limit} MB`);
    let duration;
    if (image) {
      try {
        const bitmap = await createImageBitmap(file);
        bitmap.close();
      } catch { throw new Error("图片无法解码"); }
    } else {
      duration = await inspectVideo(file);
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
    SESSION_KEY, STAGE_CHANNEL, makeId, clone, html, clock, voices, segmentLabels, giftModeLabels, newPolicy,
    newCue, newSegment, loadData, saveData, getRole, getDuration, assetUrl, importAsset, speak, connectStage,
  };
})();
