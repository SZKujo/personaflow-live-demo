(() => {
  "use strict";

  const { STAGE_CHANNEL, connectStage, speak } = globalThis.PersonaFlowMvp;
  const { StageSurface } = globalThis.PersonaFlowMvp;

  const requestedChannel = new URLSearchParams(location.search).get("channel");
  const channelName = requestedChannel?.startsWith(STAGE_CHANNEL + "-") ? requestedChannel : STAGE_CHANNEL;
  const emit = (type, visit) => sendStage({ from: "stage", type, visit });
  const surface = new StageSurface(document.querySelector(".stage-output"),
    visit => emit("ended", visit), visit => emit("error", visit));
  surface.show();

  document.querySelector("#enable-audio").addEventListener("click", event => {
    surface.setMuted(false);
    event.currentTarget.hidden = true;
  });

  const sendStage = connectStage(channelName, () => window.opener, data => {
    if (data?.from !== "workbench") return;
    if (data.type === "ping") emit("ready");
    if (data.type === "source") surface.show(data.snapshot);
    if (data.type === "speak" && !surface.muted) speak(data.text, data.voice);
    if (data.type === "stop-speech") window.speechSynthesis?.cancel();
  });

  window.addEventListener("pagehide", () => emit("closed"));
  emit("ready");
})();
