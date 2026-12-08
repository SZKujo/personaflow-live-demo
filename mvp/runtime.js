(() => {
  "use strict";

  const { SESSION_KEY, clone, getDuration, makeId } = globalThis.PersonaFlowMvp;

  const eventLabels = {
    waiting: "待回应", manual: "待人工", playing: "模拟执行中", completed: "模拟已回应",
    skipped: "已跳过", cancelled: "已撤销", display: "仅展示",
  };
  const eventLife = 30000;
  const giftWindow = 2000;

  function matchesRule(text, rule) {
    return rule.split(/[、，,\n]/).some(term => term.trim() && text?.includes(term.trim()));
  }

  function restore() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(SESSION_KEY));
      if (saved?.program?.segments && saved?.role) return saved;
    } catch {}
    return null;
  }

  class Rehearsal {
    constructor(onChange, onCue) {
      this.session = restore();
      this.onChange = onChange;
      this.onCue = onCue;
      if (this.session) {
        const { checks, mode, phase } = this.session;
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
    get active() { return this.session && this.session.phase !== "ended"; }
    get elapsed() {
      return this.session?.startedAt ? Math.max(0, (Date.now() - this.session.startedAt) / 1000) : 0;
    }
    get atLimit() { return this.elapsed >= (this.segment?.seconds ?? Infinity); }

    prepare(program, role, assets, mode) {
      if (this.active) return false;
      this.session = {
        id: makeId(), mode, program: {
          ...clone(program),
          segments: program.segments.map(segment => ({ ...clone(segment), seconds: getDuration(segment, assets) })),
        },
        role: clone(role), phase: "ready", checks: {
          assets: true, source: false, audio: false, live: false, interaction: false, audience: false,
        },
        index: 0, visit: makeId(), startedAt: 0, cursor: 0, task: null, clipEnded: false,
        automatic: true, autoReplies: true, events: [], attention: "",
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
      return this.session?.program.segments.some(segment => segment.type === "live" &&
        (segment.policy.comments || segment.policy.gifts));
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

    canRespond(type) {
      const s = this.session;
      return s?.phase === "running" && this.segment.type === "live" &&
        !(s.automatic && this.atLimit) && this.segment.policy[type === "gift" ? "gifts" : "comments"];
    }

    addEvent(input) {
      const s = this.session;
      if (!s || !["ready", "running", "awaiting_stop"].includes(s.phase)) return;
      const now = Date.now();
      const eligible = this.canRespond(input.type);
      const gift = input.type === "gift";
      const existing = eligible && gift && s.events.find(event => event.status === "waiting" &&
        event.type === "gift" && event.viewer === input.viewer && event.gift === input.gift &&
        now - event.updatedAt <= giftWindow && event.visit === s.visit);
      if (existing) {
        existing.quantity += input.quantity;
        existing.updatedAt = now;
      } else {
        const repeat = !gift && s.events.some(event => event.visit === s.visit && event.viewer === input.viewer &&
          event.text === input.text && now - event.createdAt < giftWindow);
        const skip = eligible && (repeat || matchesRule(input.text, this.segment.policy.skip) ||
          ["刷屏", "身份证", "手机号", "联系方式"].some(word => input.text?.includes(word)));
        const requiresReview = input.text?.startsWith("待确认");
        const status = !eligible ? "display" : skip ? "skipped" :
          (!s.autoReplies || requiresReview) ? "manual" : "waiting";
        s.events.unshift({ ...input, id: makeId(), visit: s.visit, status, createdAt: now, updatedAt: now });
        s.events = s.events.slice(0, 60);
      }
      this.commit();
    }

    review(id, operation) {
      const event = this.session?.events.find(item => item.id === id);
      if (!event || !["manual", "waiting"].includes(event.status)) return;
      if (operation === "respond") {
        if (!this.canRespond(event.type) || event.visit !== this.session.visit || Date.now() - event.createdAt > eventLife) return;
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
      if (s?.phase !== "running" || s.visit !== visit || this.segment?.type === "live" || s.clipEnded) return;
      s.clipEnded = true;
      this.commit();
      this.tick();
    }

    mediaError(visit) {
      if (this.session?.phase !== "running" || this.session.visit !== visit || this.session.attention) return;
      this.session.attention = "当前素材无法播放，可重试本段或手动切换。";
      this.commit();
    }

    retrySegment() {
      if (this.session?.phase === "running") this.enter(this.session.index);
    }

    createReply(event) {
      const style = this.segment.policy.style.trim();
      if (event.type === "comment") {
        return {
          speech: event.text.includes("累") ? `辛苦了，${event.viewer}。先歇一会儿，今天有什么想慢慢聊的？` :
            `${event.viewer}，我看到你的留言了。你愿意再跟我多说一点吗？`,
          action: style ? `轻轻点头，认真地看向镜头。${style}` : "轻轻点头，看向镜头。",
        };
      }
      const mode = this.segment.policy.giftMode;
      return {
        speech: mode !== "action" ? `谢谢${event.viewer}送的${event.quantity}个${event.gift}。` : "",
        action: mode !== "speech" ? `微笑着朝镜头轻挥手。${style}` : "",
      };
    }

    beginTask(kind, cue, event) {
      const s = this.session;
      const now = Date.now();
      s.task = {
        kind, speech: cue.speech, action: cue.action, eventId: event?.id,
        endsAt: now + Math.max(1800, (cue.speech?.length ?? 0) * 190 + 750, cue.action ? 2600 : 0),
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
      const nextCue = segment.cues[s.cursor];
      const preferred = eligible.find(event => matchesRule(event.text, segment.policy.preferred));
      const automatic = prior === "script" || !nextCue ? preferred ?? eligible.at(-1) : undefined;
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
      try { sessionStorage.setItem(SESSION_KEY, JSON.stringify(this.session)); } catch {}
      this.onChange?.();
    }
  }

  Object.assign(globalThis.PersonaFlowMvp, { eventLabels, Rehearsal });
})();
