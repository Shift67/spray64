// 遊戲數據新記法 v4（2027-01-03）：匿名裝置 ID（localStorage，不用 IP、不記個人資料）
// 打開裝置數 / 總輪數 / 重玩裝置數 / 總遊玩時間 / 每台平均，台北日桶在 Worker 端。
// __ev('start'|'replay') 開始計時；切分頁/鎖屏暫停；__ev('complete'|'car'|'round') 依遊戲換算輪數。
(function () {
  var EP = "https://ev-counter.777771110yoyo.workers.dev";
  var h = location.hostname, p = location.pathname;
  var GAME = "";
  if (h.indexOf("taipei-road-quiz") === 0) GAME = "taipei";
  else if (h.indexOf("who-is-undercover") === 0) GAME = "undercover";
  else if (h.indexOf("geofighter") === 0) GAME = "geofighter";
  else if (h.indexOf("cleaner-simulator") === 0 || (h === "shift67.github.io" && p.indexOf("/Cleaner_Simulator") === 0)) GAME = "cleaner";
  else if (h.indexOf("spray64") === 0 || (h === "shift67.github.io" && p.indexOf("/spray64") === 0)) GAME = "spray64";
  else if (h.indexOf("frenchie-yard") === 0 || (h === "shift67.github.io" && p.indexOf("/frenchie") === 0)) GAME = "frenchie";
  else if (h.indexOf("werewolf-tw") === 0 || (h === "shift67.github.io" && p.indexOf("/werewolf") === 0)) GAME = "werewolf";
  if (!GAME) return;
  var Q = new URLSearchParams(location.search);
  if (Q.get("src") === "nocount") return;
  var DEV = "";
  try {
    DEV = localStorage.getItem("evDeviceId") || "";
    if (!DEV) {
      DEV = (crypto.randomUUID ? crypto.randomUUID() : "d" + Date.now() + Math.random().toString(36).slice(2));
      localStorage.setItem("evDeviceId", DEV);
    }
  } catch (e) { DEV = "mem" + Math.random().toString(36).slice(2, 14); }
  function send(t, sec) {
    try {
      var url = EP + "/d?g=" + GAME + "&t=" + t + "&d=" + encodeURIComponent(DEV) + (sec ? "&sec=" + sec : "");
      if (navigator.sendBeacon) navigator.sendBeacon(url);
      else fetch(url, { method: "POST", keepalive: true }).catch(function () {});
    } catch (e) {}
  }
  // 打開：只在遊戲頁（根目錄或 index），同一台同一天 Worker 端只算一台
  if (p === "/" || /\/index\.html$/.test(p) || /^\/[A-Za-z_]+\/$/.test(p)) send("open");
  var timing = false, since = 0, alive = false, sub = 0;
  function flush() {
    if (!timing) return;
    var sec = Math.round((Date.now() - since) / 1000);
    since = Date.now();
    if (sec > 0) send("time", Math.min(sec, 3600));
  }
  function startTiming() { if (!timing) { timing = true; since = Date.now(); } }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) { flush(); timing = false; }
    else if (alive) startTiming();
  });
  window.addEventListener("pagehide", function () {
    flush();
    if (GAME === "geofighter" && alive) send("round"); // 沒死就關掉也算一輪
  });
  setInterval(flush, 30000);
  window.__ev = function (name) {
    if (name === "start" || name === "replay") { alive = true; startTiming(); return; }
    if (name === "round") { send("round"); return; }
    if (name === "car") { if (++sub >= 3) { sub = 0; send("round"); } return; }
    if (name === "complete") {
      if (GAME === "cleaner") { if (++sub >= 5) { sub = 0; send("round"); } }
      else if (GAME === "geofighter") { if (alive) send("round"); alive = false; flush(); timing = false; }
      else if (GAME !== "frenchie") send("round");
    }
  };
  // 法鬥、噴漆、狼人殺沒有開始按鈕流程：進遊戲即計時（法鬥輪數未定義，只記打開與時間）
  if (GAME === "frenchie" || GAME === "spray64") { alive = true; startTiming(); }
})();
