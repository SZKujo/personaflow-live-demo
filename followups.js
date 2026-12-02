"use strict";

PF.followupItems = (room,viewer) => room.memory.filter(item => item.viewerId
  ? item.viewerId === viewer.id && item.channel === PF.viewerPlatform(viewer) : PF.viewerMatches(viewer,item));
PF.eventViewer = (room,event,create = false) => {
  if (!PF.platformEvents.includes(event.type) || event.channel === "节目现场" || !event.who) return null;
  if (event.viewerId) return room.viewers.find(viewer => viewer.id === event.viewerId && PF.viewerPlatform(viewer) === event.channel) ?? null;
  const matches = room.viewers.filter(viewer => viewer.name === event.who && PF.viewerPlatform(viewer) === event.channel);
  if (matches.length === 1) {
    event.viewerId = matches[0].id;
    return matches[0];
  }
  if (matches.length > 1) {
    event.ambiguousViewer = true;
    return null;
  }
  if (!create) return null;
  const viewer = {id:"v" + PF.uid(),name:event.who,initial:event.who.at(0),channel:event.channel,label:"互动观众",mode:"无会话",consent:false,question:"",draft:"",replies:[]};
  room.viewers.push(viewer);
  event.viewerId = viewer.id;
  return viewer;
};
PF.followupState = item => item.status === "已兑现" ? "done" : item.status === "已停用" ? "dismissed" : "open";
PF.hydrateFollowupSources = () => {
  for (const [roomId,itemId,legacySource] of [["p1","m1","上一场 · 24:08"],["p2","am1","上一场 · 18:22"]]) {
    const room = PF.store.rooms[roomId];
    const item = room?.memory.find(entry => entry.id === itemId && entry.from === legacySource && !entry.evidence);
    const viewer = item && room.viewers.find(entry => PF.viewerMatches(entry,item));
    const source = viewer && PF.exampleViewerHistory(viewer)[0];
    if (!source) continue;
    item.viewerId = viewer.id;
    item.createdAt = source.occurredAt;
    item.from = sessionStamp.format(source.occurredAt);
    item.evidence = {eventId:source.id,body:source.body,reply:source.reply,at:source.occurredAt};
  }
};
PF.followupType = item => item.kind === "待兑现事项" ? "主播承诺" : "下次留意";
PF.followupKey = (kind,clip,title) => kind + ":" + (clip ?? title.normalize("NFKC").replace(/[\p{P}\p{Z}]/gu,"").toLowerCase());
PF.followupWatch = event => {
  const match = event.body.match(/(?:下次|下回|下场)(?:开播|直播|见面)?[，,\s]*(?:(?:请|记得)\s*)?(问问我|问我|提醒我|跟我聊)([^。！？!?；;\n]{2,46})/);
  if (!match) return null;
  const cue = match[2].trim().replace(/[，,\s]+$/,"");
  if (!cue || /姓名|账号|隐私|身份|急救|药|病|金额|转账|票据/.test(cue)) return null;
  return {kind:"观众互动",title:"下次" + match[1] + cue,body:"观众请主播在下一次互动时" + match[1] + cue + "。",cue};
};
PF.followupPromise = event => {
  const reply = event.response?.line ?? "";
  if (event.response?.promise) return {...event.response.promise,kind:"待兑现事项"};
  const match = reply.match(/(?:我答应你[，,:：]?|下次我会|下次我给你)([^。！？!?；;\n]{3,60})/);
  if (!match || /也许|可能|如果|尽量|试试|不一定/.test(match[1])) return null;
  return {kind:"待兑现事项",title:"下次" + match[1].trim(),body:reply,cue:match[1].trim()};
};
PF.extractFollowup = (room,event,delivered = false) => {
  if (room.live !== "live" || event.type !== "评论" || !PF.platformEvents.includes(event.type)
      || /真名|手机号|住址|身份证|联系方式|收款|未成年人/.test(event.body)) return;
  const draft = delivered ? PF.followupPromise(event) : PF.followupWatch(event);
  if (!draft) return;
  const viewer = PF.eventViewer(room,event,true);
  if (!viewer) return;
  const key = PF.followupKey(draft.kind,draft.clip,draft.title);
  const previous = PF.followupItems(room,viewer).find(item =>
    (item.followupKey ?? PF.followupKey(item.kind,item.clip,item.title)) === key);
  const time = event.occurredAt ?? Date.now();
  const evidence = {eventId:event.id,body:event.body,reply:delivered ? event.response.line : "",at:time};
  if (previous?.evidence?.eventId === event.id || previous?.status === "已停用") return;
  if (previous?.status === "可引用") {
    if (!previous.evidence) previous.evidence = evidence;
    previous.lastEvidence = evidence;
    previous.lastSeenAt = time;
    return;
  }
  const entry = {id:"m" + PF.uid(),viewerId:viewer.id,person:viewer.name,channel:event.channel,from:sessionStamp.format(time),
    createdAt:time,status:"可引用",followupKey:key,...draft,evidence};
  room.memory.unshift(entry);
  PF.log("已提取跟进事项",entry.title + " · " + event.channel,room);
};
PF.relevantFollowup = (room,event) => {
  if (PF.followupWatch(event)) return null;
  const viewer = PF.eventViewer(room,event);
  if (!viewer) return null;
  const recall = /(?:上次|昨天|还记得|约好|答应).{0,12}(?:说|聊|唱|跳|事|看|听)/.test(event.body);
  return PF.followupItems(room,viewer).find(item => {
    if (item.status !== "可引用") return false;
    if (item.kind === "观众互动" && room.startAt && item.createdAt >= room.startAt) return false;
    const keyword = item.cue?.replace(/(?:结果|怎么样|如何|了吗).*$/,"");
    const clipMention = item.clip && /唱|跳|舞|副歌|原创|弹唱/.test(event.body);
    return recall || clipMention || (keyword?.length >= 2 && event.body.includes(keyword));
  }) ?? null;
};
PF.finishClipFollowups = (room,clip,targets) => {
  if (room.live !== "live") return;
  const outputs = targets ?? PF.outputChannels(PF.program(room.programId)).filter(PF.channelReady).map(channel => channel.name);
  for (const entry of room.memory.filter(item => item.clip === clip && item.status === "可引用"
    && (item.channel ? outputs.includes(item.channel) : outputs.length > 0))) {
    entry.status = "已兑现";
    entry.completedAt = Date.now();
    entry.completion = "素材播完";
  }
};
PF.followupNotice = event => {
  const viewer = event && PF.eventViewer(PF.state,event);
  const items = viewer ? PF.followupItems(PF.state,viewer).filter(item => PF.followupState(item) === "open") : [];
  return items.length ? '<div class="followup-notice"><b>待跟进</b><span>' + PF.escape(items[0].title) + '</span>'
    + PF.button(items.length > 1 ? "查看 " + items.length + " 项" : "查看事项","open-event-memory","text small",'data-id="' + items[0].id + '"') + '</div>' : "";
};
PF.followupsView = (room,viewer) => {
  const key = PF.roomListKey("followups-" + viewer.id,room);
  const {filter} = PF.listState(key);
  const items = PF.followupItems(room,viewer);
  const visible = items.filter(item => filter === "all" ? item.status !== "已停用" : PF.followupState(item) === filter);
  const result = PF.paginate(key,visible,5);
  const count = items.filter(item => PF.followupState(item) === "open").length;
  const controls = '<div class="inline">' + PF.listFilter(key,"筛选跟进状态",[["all","未忽略"],["open","待跟进"],["done","已完成"],["dismissed","已忽略"]])
    + PF.button("+ 添加事项","add-viewer-memory","sub small") + '</div>';
  return '<div class="profile-section">' + PF.panelTitle("待跟进事项",controls)
    + (visible.length ? '<div class="ops-list">' + result.items.map(item => {
      const state = PF.followupState(item);
      const label = state === "done" ? "已完成" : state === "dismissed" ? "已忽略" : item.status === "待审阅" ? "待确认" : "待跟进";
      const data = 'data-id="' + item.id + '"';
      return '<article class="ops-item followup-item"><div class="inline between"><b>' + PF.escape(item.title) + '</b><span class="tags">'
        + PF.badge(PF.followupType(item)) + PF.badge(label,state === "done" ? "green" : "highlight") + '</span></div><p>' + PF.escape(item.body)
        + '</p><small>' + PF.escape(item.evidence ? "从互动提取 · " + item.from : item.completedAt ? "完成于 " + sessionStamp.format(item.completedAt) : item.from ?? "导播录入") + '</small>'
        + '<div class="actions">' + (state === "open" ? PF.button("完成","complete-followup","sub small",data) + PF.button("忽略","dismiss-followup","text small",data)
          : PF.button("重新打开","reopen-followup","sub small",data))
        + PF.button("编辑","edit-memory","text small",data) + (item.evidence ? PF.button("查看依据","followup-source","text small",data) : "") + '</div></article>';
    }).join("") + '</div>' + PF.pager(result) : PF.empty(count ? "此筛选下没有事项。" : "暂无待跟进事项。系统会从明确请求和已送达的主播承诺中提取。")) + '</div>';
};
PF.changeFollowup = (id,status) => {
  const viewer = PF.activeMemoryViewer();
  const item = viewer && PF.followupItems(PF.state,viewer).find(entry => entry.id === id);
  if (!item) return;
  item.status = status;
  item.completedAt = status === "已兑现" ? Date.now() : null;
  item.completion = status === "已兑现" ? "导播标记完成" : null;
  return {已兑现:"事项已完成",已停用:"事项已忽略",可引用:"已恢复为待跟进"}[status];
};

Object.assign(PF.actions,{
  "complete-followup": id => PF.changeFollowup(id,"已兑现"),
  "dismiss-followup": id => PF.changeFollowup(id,"已停用"),
  "reopen-followup": id => PF.changeFollowup(id,"可引用"),
  "followup-source": id => {
    const viewer = PF.activeMemoryViewer();
    const item = viewer && PF.followupItems(PF.state,viewer).find(entry => entry.id === id);
    const evidence = item?.lastEvidence ?? item?.evidence;
    if (!evidence) return;
    PF.dialog("事项依据",'<div class="callout"><b>' + PF.escape(sessionStamp.format(evidence.at) + " · " + item.channel)
      + '</b><p>观众 ' + PF.escape(evidence.body) + '</p>' + (evidence.reply ? '<p>主播 ' + PF.escape(evidence.reply) + '</p>' : "") + '</div>');
  }
});
