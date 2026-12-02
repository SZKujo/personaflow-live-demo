"use strict";

PF.liveForDistribution = room => room.live === "live" || room.live === "rehearsal";
PF.activeDistributionSplit = room => room.split?.phase === "active" ? room.split : null;
PF.cutaway = program => PF.roomClips(program)[0] ?? PF.clip("clip3");

PF.pkAvailable = (program = PF.program(),room = PF.state) => {
  const channels = PF.outputChannels(program);
  return PF.liveForDistribution(room)
    && channels.some(channel => channel.id === "mango")
    && (channels.length === 1 || PF.distributionMode(program) === "smart");
};

PF.routeView = (channelName,room = PF.state,program = PF.program(room.programId)) => {
  const branch = PF.activeDistributionSplit(room);
  if (room.pk.on) {
    const multi = PF.outputChannels(program).length > 1;
    if (!multi || channelName === "芒果站内") return {kind:"pk",label:multi ? "独立 PK" : "站内 PK"};
    return {kind:"cutaway",label:"预制过门",clip:PF.cutaway(program),startedAt:room.pk.startedAt};
  }
  if (branch) {
    if (channelName === branch.channel) return {kind:"branch",label:"专属接话",line:branch.line};
    return {kind:"cutaway",label:"预制过门",clip:PF.cutaway(program),startedAt:branch.cutAt};
  }
  const gift = PF.giftView(channelName,room);
  if (gift) return gift;
  if (room.source === "prerecorded") return {kind:"prerecorded",label:"公共流 · 预制片段"};
  if (room.source === "backup") return {kind:"backup",label:"公共流 · 备播"};
  return {kind:"realtime",label:"公共流",line:room.caption};
};

PF.distributionReceipt = (room,event,kind,summary) => {
  const decision = {kind,summary,eventId:event.id};
  event.distribution = decision;
  room.distributionDecision = decision;
};

PF.startSplit = (event,room,program,seconds) => {
  const now = Date.now();
  const cutAt = now + 1800;
  room.split = {
    eventId:event.id, channel:event.channel, phase:"preparing", createdAt:now, cutAt, endAt:cutAt + seconds * 1000,
    line:event.response.line,
    returnLine:program.roleId === "ache" ? "接下来，给还在路上的朋友放一小段音乐。" : "我们接着聊，今天有什么小事让你想留住？"
  };
  room.previewChannel = event.channel;
  PF.distributionReceipt(room,event,"branch",event.channel + "专属接话 · 等待句尾切点");
  PF.log("安排专属接话",event.channel + " · 其他平台在同一窗口播预制过门",room);
  return "专属接话已排入下一个切点";
};

PF.closeSplit = (room,reason,completed = false,now = Date.now()) => {
  const branch = room.split;
  if (!branch) return false;
  const active = branch.phase === "active";
  if (room.segmentAt) room.segmentAt += Math.max(0,Math.min(now,branch.endAt) - branch.createdAt);
  room.split = null;
  if (completed) room.caption = branch.returnLine;
  const summary = completed ? branch.channel + "接话结束，各平台在共同回归点继续播出" : branch.channel + " · " + reason;
  const event = room.events.find(item => item.id === branch.eventId);
  if (event) {
    PF.distributionReceipt(room,event,completed ? "merged" : "cancelled",summary);
    if (!completed && !active) event.status = "observed";
    if (completed && now >= branch.endAt) PF.extractFollowup(room,event,true);
  }
  PF.log(completed ? "已合回公共流" : active ? "已结束分流" : "已取消分流",summary,room);
  return true;
};

PF.reconcileDistribution = (program,room = PF.store.rooms[program.id]) => {
  const output = PF.outputChannels(program);
  if (room.previewChannel !== "shared" && !output.some(channel => channel.name === room.previewChannel)) room.previewChannel = "shared";
  const branch = room.split;
  let changed = false;
  if (branch && (PF.distributionMode(program) !== "smart" || output.length < 2
      || !output.some(channel => channel.name === branch.channel && channel.read))) {
    changed = PF.closeSplit(room,"模式、平台或互动权限已调整");
  }
  if (room.pk.on && !PF.pkAvailable(program,room)) {
    PF.finishPK(room);
    changed = true;
  }
  return changed;
};

PF.tickDistribution = (room,program,now) => {
  let changed = PF.reconcileDistribution(program,room);
  const branch = room.split;
  if (!branch) return changed;
  if (now >= branch.endAt) {
    const completed = branch.phase === "active";
    return PF.closeSplit(room,completed ? "到达共同回归点" : "错过可用切点，继续共播",completed,now);
  }
  if (branch.phase === "preparing" && now >= branch.cutAt) {
    branch.phase = "active";
    const event = room.events.find(item => item.id === branch.eventId);
    if (event) {
      event.status = branch.deliveredStatus ?? "auto";
      PF.distributionReceipt(room,event,"branch",branch.channel + "播专属回应，其他平台播预制过门");
    }
    PF.log("已分流",branch.channel + "切入专属接话，其他平台切入预制过门",room);
    changed = true;
  }
  return changed;
};

PF.routeResponse = event => {
  const room = PF.state;
  const program = PF.program();
  const mode = PF.distributionMode(program);
  const outputs = PF.outputChannels(program);
  const source = PF.interactionChannels(program).find(channel => channel.name === event.channel);
  const output = outputs.find(channel => channel.name === event.channel);
  const gift = PF.activeGift(room);
  const canSpeak = PF.liveForDistribution(room) && room.source === "realtime" && !room.pk.on
    && !room.split && (!gift || (event.response.public && gift.mode === "smart")) && PF.currentSegment()?.type === "实时" && !room.faulted;
  const say = (kind,summary) => {
    room.caption = event.response.line;
    PF.distributionReceipt(room,event,kind,summary);
    return summary;
  };
  if (event.response.public && canSpeak && outputs.length) return say("shared","公共问答 · 所有播出平台共用音画");
  if (mode === "shared") {
    const reason = event.response.public ? "当前环节继续播放公共流，已记录公共问题" : "公共流模式 · 已记录房间互动，公共画面继续播出";
    PF.distributionReceipt(room,event,"observed",reason);
    return reason;
  }
  const focused = event.response.focused || (event.type === "评论" && event.response.reason);
  let canFit = true;
  if (!event.response.public && canSpeak && output && source) {
    if (outputs.length === 1) return say("shared",output.name + "口播 · 当前只有一路播出");
    if (focused) {
      const seconds = Math.max(7,Math.ceil([...event.response.line].length / 4.5) + 2);
      canFit = seconds <= 12;
      if (canFit) return PF.startSplit(event,room,program,seconds);
    }
  }
  if (source?.write && PF.liveForDistribution(room)) {
    const summary = "已在" + source.name + "原聊天室模拟文字回复，公共流继续播出";
    PF.distributionReceipt(room,event,"text",summary);
    return summary;
  }
  const summary = !canFit ? "预计口播超出互动窗口，已记录，公共音画继续播出"
    : focused && !canSpeak ? "当前没有可用互动窗口，已记录，公共音画按计划播出"
    : "原聊天室未启用回复权限，已记录，公共音画继续播出";
  PF.distributionReceipt(room,event,"observed",summary);
  return summary;
};
