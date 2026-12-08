(() => {
  "use strict";

  const { SESSION_KEY, accountKey, clone, getDuration, makeId, normalizeProgram, roleReferenceId, triggerUsesCount } = globalThis.PersonaFlowMvp;

  const eventLabels = {
    waiting: "待回应", manual: "待人工", playing: "模拟执行中", completed: "模拟已回应",
    skipped: "已跳过", cancelled: "已撤销", display: "仅展示",
  };
  const eventLife = 30000;
  const giftWindow = 2000;

  function matchesRule(text, rule) {
    return rule.split(/[、，,\n]/).some(term => term.trim() && text?.includes(term.trim()));
  }

  function topicOpening(topic) {
    if (/下班|放松|疲惫|工作|通勤/.test(topic)) return "你下班后通常会做什么，让自己从工作里慢慢抽离出来？";
    if (/睡觉|失眠|夜晚|熬夜/.test(topic)) return "晚上睡不着的时候，你会找点什么事做？";
    if (/音乐|歌曲|歌单/.test(topic)) return "最近有没有哪首歌，你听完还想再放一遍？";
    return "说到这个话题，你最近有没有遇到一件印象特别深的小事？";
  }

  function restore(key) {
    try {
      const saved = JSON.parse(sessionStorage.getItem(key));
      if (saved?.program?.segments && saved?.role) return saved;
    } catch {}
    return null;
  }

  class Rehearsal {
    constructor(onChange, onCue, accountId) {
      this.storageKey = accountKey(SESSION_KEY, accountId);
      this.session = restore(this.storageKey);
      this.onChange = onChange;
      this.onCue = onCue;
      if (this.session) {
        const s = this.session;
        const { checks, mode, phase } = s;
        s.program = normalizeProgram(s.program, true);
        s.counters ??= {};
        s.appearanceId ??= roleReferenceId(s.role);
        s.baseInteraction ??= clone(s.program.interaction);
        s.interactionSource ??= "program";
        checks.live ??= mode === "formal" && ["running", "awaiting_stop"].includes(phase);
        if (phase === "ready") {
          checks.source = false;
          checks.audio = false;
          checks.audience = false;
          if (!checks.live) checks.interaction = false;
        }
      }
    }

    get segment() { return this.session?.program.segments[this.session.index]; }
    get cues() {
      const segment = this.segment;
      return segment?.scriptMode === "topic" ? [{ type: "topic", topic: segment.topic }] : segment?.cues ?? [];
    }
    get active() { return this.session && this.session.phase !== "ended"; }
    get elapsed() {
      return this.session?.startedAt ? Math.max(0, (Date.now() - this.session.startedAt) / 1000) : 0;
    }
    get atLimit() { return this.elapsed >= (this.segment?.seconds ?? Infinity); }

    prepare(program, role, assets, mode, appearanceId = roleReferenceId(role)) {
      if (this.active) return false;
      const snapshot = clone(normalizeProgram(program));
      for (const menu of snapshot.menus) {
        for (const rule of menu.rules) rule.mediaSeconds = assets.find(asset => asset.id === rule.assetId)?.duration;
      }
      this.session = {
        id: makeId(), mode, program: {
          ...snapshot,
          segments: snapshot.segments.map(segment => ({ ...segment, seconds: getDuration(segment, assets) })),
        },
        role: clone(role), phase: "ready", checks: {
          assets: true, source: false, audio: false, live: false, interaction: false, audience: false,
        },
        index: 0, visit: makeId(), startedAt: 0, cursor: 0, task: null, clipEnded: false,
        automatic: true, autoReplies: true, events: [], attention: "", topic: "",
        appearanceId, counters: {},
        baseInteraction: clone(snapshot.interaction), interactionSource: "program",
      };
      this.commit();
      return true;
    }

    check(name, passed) {
      const s = this.session;
      if (!s || !Object.hasOwn(s.checks, name) || s.phase === "ended") return;
      const { checks } = s;
      if (checks[name] === passed) return;
      if (name === "live" && (s.mode !== "formal" || s.phase !== "ready" || (passed && !this.canMarkLive))) return;
      if (passed && name === "audio" && !checks.source) return;
      if (passed && name === "audience" && !(checks.live && checks.source && checks.audio)) return;
      if (passed && name === "interaction" && !(checks.live && this.needsInteraction)) return;
      checks[name] = passed;
      if (!passed && name === "source") checks.audio = false;
      if (!passed && ["source", "audio", "live"].includes(name)) checks.audience = false;
      if (!passed && name === "live") checks.interaction = false;
      this.commit();
    }

    get canMarkLive() {
      const s = this.session;
      return s?.mode === "formal" && s.phase === "ready" && s.checks.assets && s.checks.source && s.checks.audio;
    }

    get needsInteraction() {
      const program = this.session?.program;
      return program?.segments.some(segment => this.interactionEnabled(segment));
    }

    menuFor(segment) {
      if (segment?.type !== "live" || segment.menuEnabled === false) return;
      return this.session.program.menus.find(menu => menu.id === segment.menuId);
    }

    interactionEnabled(segment = this.segment) {
      return segment?.type === "live" && (
        (segment.globalInteraction !== false && this.session.program.interaction.rules.some(rule => rule.enabled)) ||
        this.menuFor(segment)?.rules.some(rule => rule.enabled) === true
      );
    }

    setAppearance(id) {
      const s = this.session;
      if (s?.phase !== "ready" || !id || id === s.appearanceId) return;
      s.appearanceId = id;
      s.checks.audio = false;
      s.checks.audience = false;
      this.commit();
    }

    setInteraction(id, interaction) {
      const s = this.session;
      if (s?.phase !== "ready" || id === s.interactionSource) return;
      s.interactionSource = id;
      s.program.interaction = clone(interaction);
      s.checks.interaction = false;
      this.commit();
    }

    get canStart() {
      const s = this.session;
      if (!s || s.phase !== "ready" || !s.checks.assets || !s.checks.source) return false;
      if (s.mode === "rehearsal") return true;
      return this.canMarkLive && s.checks.live && s.checks.audience && (!this.needsInteraction || s.checks.interaction);
    }

    start() {
      if (!this.canStart) return;
      this.session.phase = "running";
      this.enter(0);
    }

    enter(index) {
      const s = this.session;
      for (const event of s.events) {
        if (["waiting", "manual", "playing"].includes(event.status)) event.status = "display";
      }
      if (index >= s.program.segments.length) {
        s.phase = "awaiting_stop";
        s.task = null;
        this.commit();
        return;
      }
      s.index = index;
      s.visit = makeId();
      s.startedAt = Date.now();
      s.cursor = 0;
      s.task = null;
      s.topic = "";
      s.interactionCutoff = false;
      s.clipEnded = false;
      s.attention = "";
      this.commit();
      this.tick();
    }

    jump(index) {
      if (this.session?.phase !== "running" || index < 0 || index >= this.session.program.segments.length) return;
      this.enter(index);
    }

    setAdvance(automatic) {
      if (this.session?.phase !== "running") return;
      this.session.automatic = automatic;
      if (!automatic) this.session.attention = "";
      this.commit();
      this.tick();
    }

    setAutoReplies(on) {
      const s = this.session;
      if (s?.phase !== "running" || this.segment.type !== "live") return;
      s.autoReplies = on;
      if (!on) for (const event of s.events) {
        if (event.status === "waiting" && !event.manual) event.status = "cancelled";
      }
      this.commit();
    }

    get menu() {
      return this.menuFor(this.segment);
    }

    canRespond() {
      const s = this.session;
      return s?.phase === "running" && this.interactionEnabled() && !(s.automatic && this.atLimit);
    }

    matchTrigger(input) {
      const matches = rule => rule.enabled && rule.type === input.type && (
        !rule.match || (rule.type === "gift" ? rule.match === input.gift : matchesRule(input.text, rule.match))
      );
      const menuRule = this.menu?.rules.find(matches);
      const rule = menuRule || (this.segment.globalInteraction !== false && this.session.program.interaction.rules.find(matches));
      return rule ? { rule, source: menuRule ? this.menu.name : "全局互动", menu: Boolean(menuRule) } : null;
    }

    addEvent(input) {
      const s = this.session;
      if (!s || !["ready", "running", "awaiting_stop"].includes(s.phase)) return;
      const now = Date.now();
      const eligible = this.canRespond();
      const gift = input.type === "gift";
      const trigger = eligible ? this.matchTrigger(input) : null;
      const existing = gift && trigger && s.events.find(event => event.status === "waiting" &&
        event.rule?.id === trigger.rule.id && event.viewer === input.viewer && event.gift === input.gift &&
        now - event.updatedAt <= giftWindow && event.visit === s.visit);
      if (existing) {
        existing.quantity += input.quantity;
        existing.updatedAt = now;
      } else {
        const repeat = input.type === "comment" && s.events.some(event => event.visit === s.visit && event.viewer === input.viewer &&
          event.text === input.text && now - event.createdAt < giftWindow);
        const skip = eligible && (repeat || matchesRule(input.text, s.program.interaction.skip) ||
          ["刷屏", "身份证", "手机号", "联系方式"].some(word => input.text?.includes(word)));
        const requiresReview = input.text?.startsWith("待确认");
        let status = skip ? "skipped" : "display";
        let note = eligible ? "未匹配启用的触发规则" : "";
        if (trigger && !skip) {
          const { rule } = trigger;
          const counts = triggerUsesCount(input.type);
          const bucket = s.counters[rule.id] ??= { lastAt: null };
          if (counts) bucket.count = (bucket.count ?? 0) + (input.quantity ?? 1);
          if (counts && bucket.count < rule.threshold) note = `累计 ${bucket.count} / ${rule.threshold}`;
          else if (bucket.lastAt !== null && now - bucket.lastAt < rule.cooldown * 1000) note = "触发间隔未到";
          else {
            if (counts) bucket.count = 0;
            bucket.lastAt = now;
            status = (!s.autoReplies || requiresReview) ? "manual" : "waiting";
            note = "";
          }
        }
        if (skip) note = "已跳过重复或命中屏蔽的评论";
        s.events.unshift({ ...input, id: makeId(), visit: s.visit, status, note, rule: trigger?.rule,
          source: trigger?.source, menu: trigger?.menu, createdAt: now, updatedAt: now });
        s.events = s.events.slice(0, 60);
      }
      this.commit();
    }

    review(id, operation) {
      const event = this.session?.events.find(item => item.id === id);
      if (!event || !["manual", "waiting"].includes(event.status)) return;
      if (operation === "respond") {
        if (!this.canRespond() || event.visit !== this.session.visit || Date.now() - event.createdAt > eventLife) return;
        event.status = "waiting";
        event.manual = true;
      } else {
        event.status = operation === "ignore" ? "skipped" : "cancelled";
      }
      this.commit();
      this.tick();
    }

    clipFinished(visit) {
      const s = this.session;
      if (s?.phase !== "running") return;
      if (s.task?.assetId && s.task.id === visit) {
        s.task.endsAt = Date.now();
        this.tick();
        return;
      }
      if (s.visit !== visit || this.segment?.type === "live" || s.clipEnded) return;
      s.clipEnded = true;
      this.commit();
      this.tick();
    }

    mediaError(visit) {
      const s = this.session;
      if (s?.phase !== "running") return;
      if (s.task?.assetId && s.task.id === visit) {
        const event = s.events.find(item => item.id === s.task.eventId);
        if (event) {
          event.status = "skipped";
          event.note = "节目视频无法播放，已回到实时画面";
        }
        s.task = null;
        this.commit();
        return;
      }
      if (s.visit !== visit || s.attention) return;
      s.attention = "当前素材无法播放，可重试本段或手动切换。";
      this.commit();
    }

    retrySegment() {
      if (this.session?.phase === "running") this.enter(this.session.index);
    }

    createReply(event) {
      const rule = event.rule ?? {};
      if (rule.mode === "clip") return { assetId: rule.assetId, mediaSeconds: rule.mediaSeconds };
      if (rule.mode === "fixed") return { speech: rule.speech, action: rule.action, assetId: rule.assetId, mediaSeconds: rule.mediaSeconds };
      const { topic } = this.session;
      const mode = rule.replyMode;
      const guidance = [this.session.program.interaction.style, rule.instruction].filter(Boolean).join(" ");
      if (event.type === "comment") {
        return {
          speech: topic ? `${event.viewer}，我听到了。${topicOpening(topic)}` :
            event.text.includes("累") ? `辛苦了，${event.viewer}。先歇一会儿，今天有什么想慢慢聊的？` :
            `${event.viewer}，我看到你的留言了。你愿意再跟我多说一点吗？`,
          action: "轻轻点头，认真地看向镜头。",
          guidance,
        };
      }
      const speech = {
        gift: `谢谢${event.viewer}送的${event.quantity}个${event.gift}。`,
        like: `谢谢${event.viewer}，你已经点了${event.totalLikes ?? event.quantity}个赞。`,
        follow: `谢谢${event.viewer}的关注，欢迎下次再来。`,
        entry: `欢迎${event.viewer}进来坐坐。`,
      };
      return {
        speech: mode === "action" ? "" : speech[event.type],
        action: mode === "speech" ? "" : "微笑着朝镜头轻挥手。",
        guidance,
      };
    }

    beginTask(kind, cue, event) {
      const s = this.session;
      const now = Date.now();
      if (kind === "script" && cue.type === "topic") {
        s.topic = cue.topic;
        cue = { speech: topicOpening(cue.topic), action: "放松坐姿，稍稍前倾。" };
      }
      const prelude = cue.assetId && (cue.speech || cue.action);
      const assetId = prelude ? "" : cue.assetId;
      s.task = {
        id: makeId(), kind, speech: cue.speech, action: cue.action, eventId: event?.id, startedAt: now,
        assetId, nextAssetId: prelude ? cue.assetId : "", mediaSeconds: cue.mediaSeconds,
        endsAt: now + (assetId ? (cue.mediaSeconds ?? 1) * 1000 + 2500 :
          Math.max(1800, (cue.speech?.length ?? 0) * 190 + 750, cue.action ? 2600 : 0)),
      };
      if (event) {
        event.status = "playing";
        event.reply = cue;
      }
      this.commit();
      this.onCue?.(s.task, s.role.voice);
    }

    tick() {
      const s = this.session;
      if (s?.phase !== "running" || s.attention) return;
      const segment = this.segment;
      if (segment.type !== "live") {
        if (s.automatic && s.clipEnded) this.enter(s.index + 1);
        return;
      }

      const now = Date.now();
      const due = s.automatic && this.atLimit;
      let changed = s.interactionCutoff !== due;
      s.interactionCutoff = due;
      const eligible = [];
      for (const event of s.events) {
        if (!["manual", "waiting"].includes(event.status)) continue;
        if (due || now - event.createdAt > eventLife) {
          event.status = "display";
          changed = true;
        } else if (event.status === "waiting" && (event.manual || s.autoReplies) &&
          (event.type !== "gift" || event.manual || now - event.updatedAt >= giftWindow)) {
          eligible.push(event);
        }
      }

      if (s.task && now < s.task.endsAt) {
        if (changed) this.commit();
        return;
      }
      if (s.task?.nextAssetId) {
        Object.assign(s.task, { id: makeId(), speech: "", action: "", assetId: s.task.nextAssetId, nextAssetId: "",
          startedAt: now, endsAt: now + (s.task.mediaSeconds ?? 1) * 1000 + 2500 });
        this.commit();
        return;
      }
      const prior = s.task?.kind;
      if (s.task?.kind === "script") s.cursor++;
      if (s.task?.kind === "reply") {
        const event = s.events.find(item => item.id === s.task.eventId);
        if (event) event.status = "completed";
      }
      if (s.task) {
        s.task = null;
        changed = true;
      }

      const manual = eligible.find(event => event.manual);
      const nextCue = this.cues[s.cursor];
      const automatic = prior === "script" || !nextCue
        ? eligible.findLast(event => event.menu) ?? eligible.at(-1) : undefined;
      const reply = !due && (manual ?? automatic);
      if (reply) this.beginTask("reply", this.createReply(reply), reply);
      else if (nextCue) this.beginTask("script", nextCue);
      else if (due) this.enter(s.index + 1);
      else if (changed) this.commit();
    }

    end() {
      if (!this.active) return;
      this.session.phase = "ended";
      this.session.task = null;
      for (const event of this.session.events) {
        if (["playing", "waiting", "manual"].includes(event.status)) event.status = "cancelled";
      }
      this.commit();
    }

    commit() {
      try { sessionStorage.setItem(this.storageKey, JSON.stringify(this.session)); } catch {}
      this.onChange?.();
    }
  }

  Object.assign(globalThis.PersonaFlowMvp, { eventLabels, Rehearsal });
})();
