(() => {
  "use strict";

  const { STAGE_CHANNEL, STAGE_SIZE, connectStage, speak } = globalThis.PersonaFlowMvp;
  const { StageSurface } = globalThis.PersonaFlowMvp;

  const requestedChannel = new URLSearchParams(location.search).get("channel");
  const channelName = requestedChannel?.startsWith(STAGE_CHANNEL + "-") ? requestedChannel : STAGE_CHANNEL;
  const emit = (type, visit) => sendStage({ from: "stage", type, visit });
  const surface = new StageSurface(document.querySelector(".stage-output"),
    visit => emit("ended", visit), visit => emit("error", visit));
  surface.show();

  function fitWindow() {
    if (!window.opener) return;
    const chromeWidth = Math.max(0, window.outerWidth - window.innerWidth);
    const chromeHeight = Math.max(0, window.outerHeight - window.innerHeight);
    const unit = Math.floor(Math.min(STAGE_SIZE.width / 9,
      (screen.availWidth - chromeWidth) / 9, (screen.availHeight - chromeHeight) / 16));
    const width = unit * 9;
    const height = unit * 16;
    if (unit > 0 && (window.innerWidth !== width || window.innerHeight !== height)) {
      window.resizeTo(width + chromeWidth, height + chromeHeight);
    }
  }

  document.querySelector("#enable-audio").addEventListener("click", event => {
    surface.setMuted(false);
    event.currentTarget.hidden = true;
  });

  const sendStage = connectStage(channelName, () => window.opener, data => {
    if (data?.from !== "workbench") return;
    if (data.type === "ping") emit("ready");
    if (data.type === "fit-window") fitWindow();
    if (data.type === "source") surface.show(data.snapshot);
    if (data.type === "speak" && !surface.muted) speak(data.text, data.voice);
    if (data.type === "stop-speech") window.speechSynthesis?.cancel();
  });

  window.addEventListener("pagehide", () => emit("closed"));
  requestAnimationFrame(fitWindow);
  emit("ready");
})();
