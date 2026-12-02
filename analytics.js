"use strict";

PF.seedOnlineSeries = (channels,second,variant = 0) => [0.18,0.43,0.69,0.91].map((share,index) => ({
  at:Math.round(second * share),
  online:Object.fromEntries(channels.map((name,i) => [name,[19,37,53,46][index] + variant * 7 + i * [6,13,22,17][index]]))
}));
PF.roomSamples = (room,program) => {
  if (!room.samples) {
    const seeded = ["p1","p2"].includes(program.id) && room.events.some(event => ["e1","a1"].includes(event.id));
    room.samples = seeded ? PF.seedOnlineSeries(PF.outputChannels(program).map(channel => channel.name),room.elapsed,program.id === "p2" ? 1 : 0) : [];
  }
  return room.samples;
};
PF.makeReport = (samples,events,names,duration) => {
  const settled = event => ["auto","approved"].includes(event.status);
  const rows = names.map(name => {
    const streamEvents = events.filter(event => event.channel === name);
    return {
      name, online:samples.at(-1)?.online[name] ?? 0,
      peak:Math.max(0,...samples.map(sample => sample.online[name] ?? 0)),
      comments:streamEvents.filter(event => event.type === "评论").length,
      gifts:streamEvents.filter(event => event.type === "礼物").length,
      replies:streamEvents.filter(settled).length
    };
  });
  return {rows,samples:structuredClone(samples),duration};
};
PF.snapshotReport = (room = PF.state,program = PF.program(room.programId)) => {
  const samples = PF.roomSamples(room,program);
  const names = [...new Set([
    ...PF.outputChannels(program).map(channel => channel.name),
    ...samples.flatMap(sample => Object.keys(sample.online)),
    ...room.events.filter(event => PF.platformEvents.includes(event.type)).map(event => event.channel)
  ])];
  return PF.makeReport(samples,room.events,names,Math.floor(PF.elapsed(room)));
};
PF.archiveReport = replay => {
  if (replay.report) return replay.report;
  if (replay.id !== "r1") return null;
  const p = PF.program();
  const names = p.id === "p2" ? ["B站","抖音"] : ["芒果站内","B站"];
  return PF.makeReport(PF.seedOnlineSeries(names,PF.seconds(replay.duration),2),structuredClone(PF.demoEvents[p.id] ?? []),names,PF.seconds(replay.duration));
};
PF.reportTotals = (report,platform = "all") => {
  const rows = report.rows.filter(row => platform === "all" || row.name === platform);
  const sum = key => rows.reduce((total,row) => total + row[key],0);
  const series = report.samples.map(sample => ({at:sample.at,value:rows.reduce((count,row) => count + (sample.online[row.name] ?? 0),0)}));
  return {rows,series,online:sum("online"),peak:Math.max(0,...series.map(item => item.value)),comments:sum("comments"),gifts:sum("gifts"),replies:sum("replies")};
};
PF.analyticsPreview = () => {
  const room = PF.state;
  const totals = PF.reportTotals((room.live === "ended" && room.replays[0]?.report) || PF.snapshotReport());
  return PF.panelTitle("本场数据",'<a href="' + PF.href("analytics") + '" class="plain-link">数据复盘 ↗</a>')
    + '<div class="mini-metrics">' + [[PF.state.live === "ended" ? "峰值在线" : "在线观众",PF.state.live === "ended" ? totals.peak : totals.online],["本场评论",totals.comments],["已回复互动",totals.replies]].map(([label,value]) => '<div><small>' + label + '</small><strong>' + value + '</strong></div>').join("") + '</div>';
};
PF.analytics = () => {
  const room = PF.state;
  const selected = room.analyticsSelection ?? "current";
  const replay = room.replays.find(item => item.id === selected);
  const report = replay ? PF.archiveReport(replay) : room.live === "ended" && room.replays[0]?.report ? room.replays[0].report : PF.snapshotReport();
  const live = !replay && PF.liveForDistribution(room);
  const filter = PF.sessionControl("analytics","analytics-session",selected,PF.liveForDistribution(room) ? "本场实时" : "本场数据");
  const header = PF.header("数据复盘",PF.escape(PF.program().name) + " · 模拟数据",filter + (live ? PF.button("模拟流量变化","sample-audience","sub") : ""));
  if (!report) return header + '<section class="panel">' + PF.empty("此历史场次暂无数据明细。") + '</section>';
  const platform = report.rows.some(row => row.name === room.analyticsPlatform) ? room.analyticsPlatform : "all";
  const totals = PF.reportTotals(report,platform);
  const pending = room.events.filter(event => event.status === "review").length;
  const platformControl = '<select id="analytics-platform" aria-label="筛选数据平台"><option value="all">全部平台</option>'
    + report.rows.map(row => '<option' + (platform === row.name ? " selected" : "") + '>' + PF.escape(row.name) + '</option>').join("") + '</select>';
  const metrics = [[live ? "当前在线" : "直播时长",live ? totals.online : PF.time(report.duration)],["峰值在线",totals.peak],["评论",totals.comments],["已回复互动",totals.replies]];
  return header + '<div class="metric-cards">' + metrics.map(([label,value]) => '<article class="metric-card panel"><span>' + label + '</span><strong>' + value + '</strong></article>').join("") + '</div>'
    + '<div class="ops-grid"><section class="panel">' + PF.panelTitle("在线趋势",platformControl)
    + PF.onlineChart(totals.series,totals.peak) + '</section><section class="panel">' + PF.panelTitle("本场观察",live ? PF.button("查看场控建议","signal","sub small",'data-id="直播指标"') : '<a class="plain-link" href="' + PF.href("memory") + '">跨场记忆 ↗</a>')
    + '<p class="insight">' + PF.escape(PF.audienceInsight(totals,live)) + '</p>'
    + '<div class="inline">' + PF.badge(totals.gifts + " 条礼物事件") + (live ? PF.badge(pending + " 条互动待确认",pending ? "amber" : "") : "") + '</div></section></div>'
    + '<section class="panel stacked-panel">' + PF.panelTitle("平台明细") + (totals.rows.length ? PF.table(["平台",live ? "当前在线" : "末次在线","平台峰值","评论","礼物","已回复"],
      totals.rows.map(row => [PF.escape(row.name),row.online,row.peak,row.comments,row.gifts,row.replies])) : PF.empty("本场还没有平台数据。")) + '</section>';
};
PF.onlineChart = (series,peak) => {
  if (!series.length) return PF.empty("实时采样后会在这里显示变化。");
  return '<div class="online-chart" aria-label="在线人数趋势">' + series.slice(-10).map(point => '<div class="chart-point"><span class="chart-value">' + point.value
    + '</span><span class="chart-bar" style="--bar-height:' + Math.round(100 * point.value / (peak || 1)) + '%" aria-hidden="true"></span><time>' + PF.time(point.at) + '</time></div>').join("") + '</div>';
};
PF.audienceInsight = (totals,live) => {
  if (!totals.series.length) return "等待第一条采样。采样后可查看在线趋势，再结合评论数量判断是否调整节目节奏。";
  const recent = totals.series.slice(-2);
  const delta = recent.length === 2 ? recent[1].value - recent[0].value : 0;
  if (!live) return "本场同步在线峰值为 " + totals.peak + "，共收到 " + totals.comments + " 条评论。可结合回放定位具体段落。";
  if (delta < 0) return "最近两次采样在线减少 " + Math.abs(delta) + " 人。可以先用一个容易回答的问题把观众带回聊天。";
  return delta > 0 ? "最近两次采样在线增加 " + delta + " 人。保持当前环节，给新来的观众补一句上下文。" : "当前在线平稳。继续观察互动内容再调整节奏。";
};

PF.actions["sample-audience"] = () => {
  const room = PF.state;
  if (!PF.liveForDistribution(room)) return "开播或彩排后可以采样";
  const samples = PF.roomSamples(room,PF.program());
  const channels = PF.outputChannels();
  if (!channels.length) return "请先配置播出平台";
  const previous = samples.at(-1)?.online ?? {};
  samples.push({
    at:Math.floor(PF.elapsed(room)),
    online:Object.fromEntries(channels.map((channel,index) => [channel.name,Math.max(0,(previous[channel.name] ?? 20) + (samples.length % 2 === 0 ? 8 : -5) + index)]))
  });
  return "已采集一组模拟在线数据";
};
