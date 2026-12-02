"use strict";

const PF = {};
PF.route = "programs";
PF.storageKey = "personaflow-demo-v2";
PF.sources = ["评论", "礼物", "点赞", "现场声音", "现场画面", "业务信号", "热点", "直播指标"];
PF.policies = ["关闭", "仅观察", "导演确认", "按规则响应"];
PF.defaultPolicies = ["按规则响应","按规则响应","仅观察","关闭","关闭","仅观察","导演确认","导演确认"];
PF.platformEvents = ["评论","礼物","点赞"];
PF.distributionLabels = {shared:"公共流",smart:"智能推流"};
PF.distributionMode = program => program.distribution === "smart" ? "smart" : "shared";
PF.clips = [
  {id:"clip1", roleId:"jiaxin", name:"嘉欣 · 一小段舞", kind:"舞蹈", length:30.8, detail:"预制视频 · 舞蹈表演",
    video:"assets/jiaxin-talent.mp4", image:"assets/jiaxin-dance-poster.jpg", endImage:"assets/jiaxin-dance-end.jpg"},
  {id:"clip2", roleId:"ache", name:"阿澈 · 给晚归的人", kind:"吉他弹唱", length:30, detail:"原创副歌 · 才艺表演", image:"assets/sing.jpg"},
  {id:"clip3", name:"稍后回来", kind:"备播", length:15, detail:"模型异常时使用"}
];
PF.baseSegments = [
  {id:"s1", name:"进来坐坐", length:70, type:"剧本", script:"晚上好，忙完了吗？进来坐会儿。"},
  {id:"s2", name:"聊聊今天", length:180, type:"实时", script:"今天过得怎么样？想说什么就慢慢说，我在听。"},
  {id:"s3", name:PF.clips[0].name, length:Math.ceil(PF.clips[0].length), type:"预制", clip:"clip1", script:"给还没睡的朋友跳一小段。"},
  {id:"s4", name:"互道晚安", length:55, type:"剧本", script:"今晚就到这里啦。回去早点睡，晚安。"}
];

PF.newRoom = programId => ({
  programId, pageFilter:"全部", platformFilter:"all", selectedEvent:"",
  live:"ready", source:"realtime", clip:"clip1", clipAt:null, startAt:null, elapsed:0,
  segment:null, segmentAt:null, muted:false, captions:true, caption:"等待节目编排。",
  lastAction:"等待开播", events:[], signals:PF.demoSignals(programId), memory:[], viewers:[],
  split:null, distributionDecision:null, previewChannel:"shared",
  replays:[], logs:[], pk:{on:false, opponent:"阿澈", own:0, other:0, ends:0, last:"", voters:[]}
});

PF.read = () => {
  try {
    const current = JSON.parse(localStorage.getItem(PF.storageKey));
    if (current?.programs?.length && current.rooms) return PF.restoreDistribution(current);
    const legacy = JSON.parse(localStorage.getItem("personaflow-demo-v1"));
    if (legacy?.programs?.length) return PF.upgrade(legacy);
  } catch {}
  return PF.seed();
};
Object.defineProperty(PF, "state", {get: () => PF.store.rooms[PF.store.roomId]});
PF.save = () => {
  try {
    localStorage.setItem(PF.storageKey,JSON.stringify(PF.store));
    document.getElementById("storage-warning").hidden = true;
  } catch {
    document.getElementById("storage-warning").hidden = false;
  }
};
PF.uid = () => baseId++;
let baseId = Date.now();
PF.escape = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
PF.time = seconds => {
  const n = Math.max(0, Math.floor(seconds));
  return [Math.floor(n / 60), n % 60].map(v => String(v).padStart(2, "0")).join(":");
};
PF.elapsed = (room = PF.state) => room.startAt ? (Date.now() - room.startAt) / 1000 : room.elapsed;
PF.program = (id = PF.store.roomId) => PF.store.programs.find(p => p.id === id) ?? PF.store.programs[0];
PF.libraryRole = id => PF.store.roles.find(role => role.id === id);
PF.role = (program = PF.program()) => {
  const room = PF.store.rooms[program.id];
  if (room && ["live","rehearsal"].includes(room.live) && room.roleSnapshot?.id === program.roleId) return room.roleSnapshot;
  return PF.libraryRole(program.roleId) ?? PF.store.roles[0];
};
PF.programChannels = (program = PF.program()) => PF.store.channels.filter(c => program.channels.includes(c.name));
PF.outputChannels = (program = PF.program()) => PF.programChannels(program).filter(c => c.output);
PF.interactionChannels = (program = PF.program()) => PF.programChannels(program).filter(c => c.read);
PF.eventVisible = (event, program = PF.program()) => !PF.platformEvents.includes(event.type)
  || PF.interactionChannels(program).some(c => c.name === event.channel);
PF.filteredEvents = (room = PF.state) => {
  const program = PF.program(room.programId);
  const {filter,query} = PF.listState(PF.roomListKey("events",room));
  return room.events.filter(event => PF.eventVisible(event, program)
    && (room.platformFilter === "all" || event.channel === room.platformFilter)
    && (room.pageFilter === "全部" || event.type === room.pageFilter)
    && (filter !== "review" || event.status === "review")
    && PF.matchesSearch(query,event.who,event.body,event.channel));
};
PF.interactionPage = (room = PF.state) => PF.paginate(PF.roomListKey("events",room),PF.filteredEvents(room),12);
PF.selectedInteraction = (room = PF.state) => {
  const selected = room.selectedEvent && PF.filteredEvents(room).find(event => event.id === room.selectedEvent);
  if (selected) return selected;
  const page = PF.interactionPage(room).items;
  return page.find(event => event.status === "review") ?? page[0];
};
PF.syncSources = (program = PF.program()) => {
  const room = PF.store.rooms[program.id];
  if (room.platformFilter !== "all" && !PF.interactionChannels(program).some(c => c.name === room.platformFilter)) room.platformFilter = "all";
  if (!PF.filteredEvents(room).some(e => e.id === room.selectedEvent)) room.selectedEvent = "";
};
PF.status = room => ({live:"直播中", rehearsal:"彩排中", ended:"已收播", ready:"待开播"})[room.live];
PF.roomRoutes = ["director","analytics","replay","memory","viewers"];
PF.href = (route, programId = PF.store.roomId) => "#" + (PF.roomRoutes.includes(route) ? "room/" + programId + "/" + route : route);
PF.currentSegment = (room = PF.state, program = PF.program(room.programId)) => program.segments.find(s => s.id === room.segment) ?? program.segments[0];
PF.clip = (id = PF.state.clip) => PF.clips.find(c => c.id === id) ?? PF.clips[0];
PF.roomClips = (program = PF.program()) => PF.clips.filter(clip => clip.roleId && clip.roleId === program.roleId
  && (!program.clipIds || program.clipIds.includes(clip.id)));
PF.scopeTimeline = program => {
  const allowed = PF.roomClips(program);
  for (const part of program.segments) {
    if (part.type !== "预制" || allowed.some(clip => clip.id === part.clip)) continue;
    const clip = allowed[0];
    Object.assign(part,clip
      ? {clip:clip.id,name:clip.name,length:clip.length,script:"接下来放一小段才艺。"}
      : {clip:null,type:"剧本",name:"才艺过渡",script:"我们接着聊会儿。"});
  }
};
PF.syncRoomClips = (program,room) => {
  PF.scopeTimeline(program);
  if (room.source === "prerecorded" && !PF.roomClips(program).some(clip => clip.id === room.clip)) {
    room.source = "realtime";
    room.clipAt = null;
    room.clipBridge = null;
  }
};
PF.log = (title, detail, room = PF.state) => {
  room.lastAction = title;
  room.logs.unshift({date:PF.time(PF.elapsed(room)), title, detail});
};
PF.policy = (name,room = PF.state,program = PF.program(room.programId)) => {
  const n = PF.sources.indexOf(name);
  return program.overrides[room.segment]?.[n] ?? program.policies[n] ?? "关闭";
};
PF.badge = (s, style = "") => '<span class="badge ' + style + '">' + PF.escape(s) + '</span>';
PF.button = (label, action, style = "", data = "") => '<button type="button" class="btn ' + style + '" data-action="' + action + '" ' + data + '>' + PF.escape(label) + '</button>';
PF.options = (opts, selected) => opts.map(x => '<option' + (x === selected ? " selected" : "") + ">" + PF.escape(x) + "</option>").join("");
PF.header = (title, subtitle, actions = "") => '<div class="page-heading"><div><h1>' + title + '</h1><p>' + subtitle + '</p></div><div class="head-actions">' + actions + '</div></div>';
PF.panelTitle = (title, aside = "") => '<div class="panel-title"><h2>' + title + '</h2>' + aside + '</div>';
PF.empty = text => '<div class="empty">' + PF.escape(text) + '</div>';
PF.no = value => value ? "" : " disabled";
PF.parseTags = value => [...new Set(value.split(/[、,，;；\n]+/).map(tag => tag.trim()).filter(Boolean))].slice(0,8);
