"use strict";

const memoryDay = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",year:"numeric",month:"long",day:"numeric"});
const memoryTime = new Intl.DateTimeFormat("zh-CN",{timeZone:"Asia/Shanghai",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});

PF.exampleViewerHistory = viewer => {
  const samples = {
    "柚子汽水":[
      ["2026-11-30T22:24:08+08:00","等你练好，想看看你跳的那一段。","好，练熟了就给你们看。"],
      ["2026-11-30T22:09:41+08:00","今天难得下班早，回来的路上还买了杯热茶。","那就趁热慢慢喝，今晚正好歇一歇。"],
      ["2026-11-29T22:18:35+08:00","睡不着又翻到你这儿了。","来坐会儿吧，今晚我们聊点轻松的。"]
    ],
    "七楼的风":[
      ["2026-11-30T21:18:22+08:00","下次还想听你自己的歌。","好呀，下次再唱一遍副歌。"],
      ["2026-11-30T21:07:04+08:00","今天也在地铁上听，快到家了。","那我再弹一小段，陪你坐完最后几站。"],
      ["2026-11-29T20:53:16+08:00","这段吉他好听，歌有名字了吗？","有，叫《给晚归的人》。"]
    ]
  };
  return (samples[viewer.name] ?? []).map(([at,body,reply],index) => ({
    id:"previous-" + viewer.id + (index ? "-" + index : ""),occurredAt:Date.parse(at),body,reply
  }));
};

PF.viewerPlatform = viewer => viewer.channel ?? "芒果站内";
PF.viewerCard = viewer => {
  if (viewer.profile) {
    const legacyId = "previous-" + viewer.id;
    const legacyIndex = viewer.profile.history.findIndex(item => item.id === legacyId && !item.occurredAt);
    if (legacyIndex !== -1) {
      const samples = PF.exampleViewerHistory(viewer);
      if (samples.length) viewer.profile.history.splice(legacyIndex,1,...samples);
    }
    if (viewer.profile.reason === "已授权的付费观众，纳入候选") viewer.profile.reason = "付费观众，可纳入重点维护";
    return viewer.profile;
  }
  const primary = ["柚子汽水","七楼的风"].includes(viewer.name);
  viewer.profile = {
    tracked:primary,
    reason:primary ? "多次回访，且有连续互动或待兑现事项" : viewer.label === "付费观众" ? "付费观众，可纳入重点维护" : "出现持续互动后可纳入重点维护",
    tags:primary ? (viewer.name === "七楼的风" ? ["喜欢原创弹唱","常在通勤时观看"] : ["夜间回访","喜欢日常聊天"]) : [],
    note:primary ? (viewer.name === "七楼的风" ? "关注原创曲的片段发布进度。" : "可以续接之前约好的才艺。") : "",
    history:PF.exampleViewerHistory(viewer)
  };
  return viewer.profile;
};
PF.viewerStatus = viewer => PF.viewerCard(viewer).tracked ? "重点维护" : "维护候选";
PF.viewerMatches = (viewer,entry) => entry.person === viewer.name && entry.channel === PF.viewerPlatform(viewer);
PF.viewerEvent = (viewer,event) => (event.viewerId ? event.viewerId === viewer.id : !event.ambiguousViewer && event.who === viewer.name) && event.channel === PF.viewerPlatform(viewer)
  && ["auto","approved"].includes(event.status) && !event.response?.reason;
PF.viewerRecord = (event,startedAt) => ({
  id:event.id,
  occurredAt:event.occurredAt ?? (Number.isFinite(startedAt) && /^\d+:[0-5]\d$/.test(event.time) ? startedAt + PF.seconds(event.time) * 1000 : null),
  body:event.body,
  reply:event.response?.line ?? ""
});
PF.captureViewerHistory = (room,startedAt) => {
  for (const viewer of room.viewers.filter(viewer => PF.viewerCard(viewer).tracked)) {
    const profile = PF.viewerCard(viewer);
    const events = room.events.filter(event => PF.viewerEvent(viewer,event) && !profile.history.some(item => item.id === event.id));
    profile.history = [...events.map(event => PF.viewerRecord(event,startedAt)),...profile.history];
  }
};

PF.renderViewerTimeline = records => {
  if (!records.length) return PF.empty("观众留言和主播回应会按日期显示在这里。");
  const days = new Map();
  const sorted = [...records].sort((a,b) => (b.occurredAt ?? 0) - (a.occurredAt ?? 0));
  for (const item of sorted) {
    const day = item.occurredAt ? memoryDay.format(item.occurredAt) : "日期缺失";
    if (!days.has(day)) days.set(day,[]);
    days.get(day).push(item);
  }
  return '<div class="conversation-timeline">' + [...days].map(([date,items]) => '<section class="conversation-day"><h3>' + PF.escape(date)
    + '</h3><ol>' + [...items].reverse().map(item => {
      const time = item.occurredAt ? '<time datetime="' + new Date(item.occurredAt).toISOString() + '">' + memoryTime.format(item.occurredAt) + '</time>'
        : '<span class="conversation-time-missing">—</span>';
      return '<li class="conversation-turn">' + time + '<div><p><span>观众</span>' + PF.escape(item.body)
        + '</p><p><span>主播</span>' + PF.escape(item.reply || "暂无回复") + '</p></div></li>';
    }).join("") + '</ol></section>').join("") + '</div>';
};
PF.sessionMemory = (room = PF.state,program = PF.program(room.programId),report = PF.snapshotReport(room,program)) => {
  const totals = PF.reportTotals(report);
  const topics = [...(room.discussedTopics ?? [])];
  return {
    text:room.summaryDraft ?? (PF.currentSegment(room,program)
      ? "本场围绕「" + PF.currentSegment(room,program).name + "」展开，收到 " + totals.comments + " 条评论，完成 " + totals.replies + " 次回应。"
        + (topics.length ? "已聊过" + topics.join("、") + "。" : "可结合回放补充话题与进展。")
      : "开播后会汇总节目段落、已聊话题和互动进展。"),
    topics,
    notes:room.logs.filter(log => /^(已开启话题|已合回公共流|切入|导演标记)/.test(log.title)).slice(0,5).map(log => ({...log})),
    pending:room.memory.filter(entry => entry.kind === "待兑现事项" && entry.status === "可引用").map(entry => entry.title)
  };
};
PF.previousMemory = replay => {
  if (replay.summary) return replay.summary;
  if (replay.id !== "r1") return {text:"这场回放暂无总结，可补录本场经历。",topics:[],notes:[],pending:[]};
  const isMusic = PF.program().id === "p2";
  return {
    text:isMusic ? "上一场聊了下班通勤和歌单，播了一段原创弹唱。答应下次继续唱副歌，给晚归的观众留了一条待办。"
      : "上一场聊了睡不着时会做什么。节目收尾约定，练熟后会展示一小段舞蹈。",
    topics:isMusic ? ["通勤歌单","原创弹唱"] : ["睡前日常","周五小事"],notes:[],
    pending:isMusic ? ["下次弹唱《给晚归的人》副歌"] : ["练熟后跳一小段"]
  };
};
PF.memoryTable = entries => entries.length ? PF.table(["记忆内容","适用对象","来源","状态","操作"],entries.map(m => [
  '<b>' + PF.escape(m.title) + '</b><small>' + PF.escape(m.kind + " · " + m.body) + '</small>',
  PF.escape(m.person) + (m.channel ? "<small>" + PF.escape(m.channel) + "</small>" : ""), PF.escape(m.from),
  PF.badge(m.status,m.status === "可引用" ? "green" : ""), PF.button("编辑","edit-memory","sub small",'data-id="' + m.id + '"')
])) : PF.empty("暂时没有可管理的记录。");

PF.sessionMemoryView = () => {
  const room = PF.state;
  const replay = room.replays.find(item => item.id === room.memorySession);
  const summary = replay ? PF.previousMemory(replay) : room.live === "ended" && room.replays[0]?.summary ? room.replays[0].summary : PF.sessionMemory();
  const selector = PF.sessionControl("memory","memory-session",replay?.id,"本场总结");
  return '<div class="ops-grid"><section class="panel">' + PF.panelTitle(replay ? "历史场次总结" : "本场总结",selector)
    + '<p class="insight">' + PF.escape(summary.text) + '</p><div class="tags">' + summary.topics.map(topic => PF.badge(topic,"highlight")).join("") + '</div>'
    + '<div class="section-actions">' + PF.button("编辑总结","edit-summary","sub small") + '</div></section>'
    + '<section class="panel">' + PF.panelTitle("待续接事项")
    + (summary.pending.length ? '<ul class="memory-bullets">' + summary.pending.map(item => '<li>' + PF.escape(item) + '</li>').join("") + '</ul>' : PF.empty("本场暂无未兑现事项。"))
    + (summary.notes.length ? '<div class="log-list">' + summary.notes.map(log => '<div class="log-row"><time>' + PF.escape(log.date) + '</time><span><b>' + PF.escape(log.title) + '</b><small>' + PF.escape(log.detail) + '</small></span></div>').join("") + '</div>' : '') + '</section></div>'
    + '<section class="panel stacked-panel">' + PF.panelTitle("节目事实与待兑现事项",PF.button("+ 添加记忆","add-memory","sub small"))
    + PF.memoryTable(room.memory.filter(entry => entry.person === "节目")) + '</section>';
};

PF.viewerMemoryView = () => {
  const room = PF.state;
  if (!room.viewers.length) return '<section class="panel">' + PF.empty("有持续互动的观众会进入候选列表。") + '</section>';
  const sorted = [...room.viewers].sort((a,b) => Number(PF.viewerCard(b).tracked) - Number(PF.viewerCard(a).tracked));
  const directory = PF.viewerDirectory("viewer-memory",room,sorted);
  const viewer = directory.selected;
  const list = directory.html;
  if (!viewer) return '<div class="viewer-grid">' + list + '</div>';
  const profile = PF.viewerCard(viewer);
  const events = (room.live === "rehearsal" ? [] : room.events).filter(event => PF.viewerEvent(viewer,event)
    && !profile.history.some(item => item.id === event.id)).map(event => PF.viewerRecord(event,room.startAt));
  const timeline = [...events,...profile.history].sort((a,b) => (b.occurredAt ?? 0) - (a.occurredAt ?? 0));
  const page = PF.paginate(PF.roomListKey("timeline-" + viewer.id),timeline,12);
  return '<div class="viewer-grid">' + list + '<section class="panel">' + PF.panelTitle(PF.escape(viewer.name),PF.badge(PF.viewerStatus(viewer),profile.tracked ? "green" : "highlight"))
    + '<p class="insight">' + PF.escape(profile.reason) + '</p><div class="tags">' + profile.tags.map(tag => PF.badge(tag,"highlight")).join("") + '</div>'
    + (profile.note ? '<p class="insight">' + PF.escape(profile.note) + '</p>' : "")
    + '<div class="section-actions">' + PF.button(profile.tracked ? "停止维护" : "纳入重点维护","track-viewer","sub small")
      + (profile.tracked ? PF.button("编辑画像","edit-profile","sub small") : "") + (viewer.mode === "无会话" ? "" : PF.button("查看观众会话","open-viewer-conversation","text small")) + '</div>'
    + PF.followupsView(room,viewer)
    + '<div class="profile-section">' + PF.panelTitle("互动记录") + PF.renderViewerTimeline(page.items) + PF.pager(page) + '</div></section></div>';
};
PF.memory = () => {
  const selected = PF.state.memoryTab ?? "session";
  const filters = [["session","直播记忆"],["viewer","观众记忆"]];
  return PF.header("跨场记忆",PF.escape(PF.program().name) + " · 场次总结与重点观众画像",'<div class="filter-bar" aria-label="记忆类型">'
    + filters.map(([key,label]) => PF.button(label,"memory-tab",selected === key ? "selected" : "",'data-id="' + key + '" aria-pressed="' + (key === selected) + '"')).join("") + '</div>')
    + (selected === "session" ? PF.sessionMemoryView() : PF.viewerMemoryView());
};

PF.activeMemoryViewer = () => PF.state.viewers.find(viewer => viewer.id === PF.state.memoryViewer)
  ?? PF.state.viewers.find(viewer => PF.viewerCard(viewer).tracked) ?? PF.state.viewers[0];

Object.assign(PF.actions,{
  "memory-tab": id => { PF.state.memoryTab = id; },
  "memory-viewer": id => { PF.state.memoryViewer = id; },
  "track-viewer": () => {
    const viewer = PF.activeMemoryViewer();
    if (!viewer) return;
    const profile = PF.viewerCard(viewer);
    profile.tracked = !profile.tracked;
    return profile.tracked ? "已纳入重点维护" : "已停止自动积累该观众的新记忆";
  },
  "edit-profile": () => {
    const viewer = PF.activeMemoryViewer();
    if (!viewer || !PF.viewerCard(viewer).tracked) return;
    const p = PF.viewerCard(viewer);
    const f = PF.fields;
    PF.dialog("编辑观众画像",f.text("tags","兴趣标签（用逗号分隔）",p.tags.join("、"),"例如：通勤常来、喜欢原创", "maxlength=100")
      + f.area("note","续聊提示",p.note,"maxlength=220"),"保存画像",d => {
      p.tags = PF.parseTags(d.get("tags"));
      p.note = d.get("note").trim();
      return "画像已保存";
    });
  },
  "add-viewer-memory": () => {
    const viewer = PF.activeMemoryViewer();
    if (!viewer) return;
    PF.memoryDialog(null,viewer);
  },
  "open-viewer-conversation": () => {
    const viewer = PF.activeMemoryViewer();
    if (!viewer) return;
    PF.state.viewerId = viewer.id;
    PF.revealViewer(PF.state,"viewer-ops",viewer.id);
    PF.go("viewers");
  },
  "open-event-memory": id => {
    const room = PF.state;
    const entry = room.memory.find(item => item.id === id);
    const viewer = entry && room.viewers.find(item => PF.followupItems(room,item).includes(entry));
    room.memoryTab = viewer ? "viewer" : "session";
    if (viewer) {
      room.memoryViewer = viewer.id;
      PF.revealViewer(room,"viewer-memory",viewer.id);
    }
    PF.go("memory");
  },
  "edit-summary": () => {
    const room = PF.state;
    const replay = room.replays.find(item => item.id === room.memorySession)
      ?? (room.live === "ended" && room.replays[0]?.summary ? room.replays[0] : null);
    const summary = replay ? PF.previousMemory(replay) : PF.sessionMemory();
    PF.dialog("编辑场次总结",PF.fields.area("text","总结",summary.text,"required maxlength=500"),"保存总结",d => {
      const text = d.get("text").trim();
      if (replay) replay.summary = {...summary,text};
      else room.summaryDraft = text;
      return "已保存场次总结";
    });
  }
});
