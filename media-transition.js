"use strict";

const performancePoses = {
  clip1:{enter:"从聊天坐姿起身，接到舞蹈首帧",leave:"收住舞步，回到聊天坐姿"},
  clip2:{enter:"从聊天坐姿转到抱琴演出姿态",leave:"放下吉他，接回聊天镜头"}
};

PF.clipStill = (clip,alt = "") => clip.image ? '<img src="' + PF.escape(clip.image) + '" alt="' + PF.escape(alt) + '">' : "";

PF.previewClip = (clip,startedAt,loop = false) => {
  const still = PF.clipStill(clip);
  if (!clip.video) return still;
  return '<div class="clip-video" data-src="' + PF.escape(clip.video) + '" data-start="' + (Number(startedAt) || 0) + '"'
    + (loop ? ' data-loop' : '') + '>' + still + '</div>';
};

PF.mountPreviewVideo = (root,previous) => {
  const slot = root.querySelector("#preview .clip-video");
  if (!slot) {
    previous?.pause();
    return;
  }

  const room = PF.state;
  const loop = slot.hasAttribute("data-loop");
  const startedAt = Number(slot.dataset.start);
  const key = [room.programId,slot.dataset.src,startedAt,loop].join("|");
  let video = previous;
  if (video?.dataset.playbackKey !== key) {
    previous?.pause();
    video = document.createElement("video");
    video.dataset.playbackKey = key;
    video.playsInline = true;
    video.loop = loop;
    video.preload = "auto";
    video.addEventListener("loadedmetadata",() => {
      const elapsed = startedAt ? Math.max(0,(Date.now() - startedAt) / 1000) : 0;
      if (elapsed > .15 && Number.isFinite(video.duration) && video.duration > 0) {
        video.currentTime = loop ? elapsed % video.duration : Math.min(elapsed,video.duration);
      }
    },{once:true});
    video.addEventListener("error",() => {
      video.hidden = true;
      if (video.isConnected) PF.toast("预制视频加载失败，已显示素材封面");
    },{once:true});
    video.src = slot.dataset.src;
  }
  video.muted = room.muted;
  slot.append(video);
  if (!video.paused || video.ended || video.error) return;
  video.play().catch(error => {
    if (error.name !== "NotAllowedError" || !video.isConnected || video.muted) return;
    room.muted = true;
    video.muted = true;
    PF.render();
  });
};

PF.performanceBridge = (room,clip,timeout = false) => ({
  path:timeout ? "演出过门" : room.camera && room.camera !== "中景" ? "按当前镜头生成" : "复用匹配的过渡",
  fallback:timeout,
  ...performancePoses[clip.id]
});

PF.transitionFrame = (phase,plan,clip,startedAt,backup = false) => {
  const delay = Math.max(0,Date.now() - startedAt);
  const leaving = phase === "returning";
  const text = backup ? "接入备用画面" : plan.fallback && !leaving ? "切换到演出镜头" : leaving ? plan.leave : plan.enter;
  const direction = leaving ? "正在回切" : "正在接入才艺";
  const still = leaving && clip.endImage ? {...clip,image:clip.endImage} : clip;
  return '<div class="performance-transition ' + (leaving ? 'leaving' : 'entering') + (plan.fallback && !leaving ? ' using-bumper' : '')
    + (clip.video ? ' video-bridge' : '') + '" style="--transition-delay:-' + delay + 'ms">' + (!plan.fallback || leaving ? PF.clipStill(still) : '')
    + '<div class="transition-label"><small>' + direction + ' · ' + PF.escape(backup ? "实时画面待恢复" : leaving ? "自动衔接" : plan.path) + ' · 模拟</small><strong>' + PF.escape(text) + '</strong></div></div>';
};

PF.refreshClipBridge = (room,clip,now) => {
  const bridge = room.clipBridge;
  if (!bridge) return false;
  const endAt = room.clipAt + clip.length * 1000;
  const phase = now >= endAt ? "returning" : now >= room.clipAt ? "playing" : "entering";
  if (phase === bridge.phase) return false;
  bridge.phase = phase;
  bridge.startedAt = phase === "returning" ? endAt : room.clipAt;
  return true;
};
