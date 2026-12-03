(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var AL = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  var cfg = { maxFileMB: 5120, maxFiles: 50, maxText: 100000, expireHours: 24, ai: false };
  var cur = null; // {code, token} of the share just created
  var screens = ["home", "sending", "write", "done", "recv", "ai"];

  function clean(v) { return String(v).toUpperCase().split("").filter(function (c) { return AL.indexOf(c) > -1; }).join("").slice(0, 6); }
  function show(n, scroll) {
    screens.forEach(function (s) { $(s).classList.toggle("hide", s !== n); });
    if (scroll !== false) $("app").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function setMsg(el, t, c) { el.textContent = t || ""; el.className = "msg" + (c ? " " + c : ""); }
  function fmt(n) {
    if (n >= 1073741824) return (n / 1073741824).toFixed(2) + " GB";
    if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
    return Math.max(1, Math.round(n / 1024)) + " KB";
  }
  var toastT;
  function toast(t) { var e = $("toast"); e.textContent = t; e.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(function () { e.classList.remove("on"); }, 2000); }
  function copy(text, done) {
    function fallback() {
      var a = document.createElement("textarea"); a.value = text; a.style.position = "fixed"; a.style.opacity = "0";
      document.body.appendChild(a); a.select(); try { document.execCommand("copy"); toast(done); } catch (e) { toast("Copy failed"); } a.remove();
    }
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(function () { toast(done); }, fallback);
    else fallback();
  }
  async function api(url, opts) {
    var r = await fetch(url, opts), d = {};
    try { d = await r.json(); } catch (e) {}
    if (!r.ok) throw new Error(d.error || "Something went wrong (" + r.status + ")");
    return d;
  }
  function shareLink(code) { return location.origin + location.pathname + "?c=" + code; }

  // ----- config
  fetch("/api/config").then(function (r) { return r.json(); }).then(function (c) {
    cfg = c;
    var big = c.maxFileMB >= 1024 ? (c.maxFileMB / 1024).toFixed(c.maxFileMB % 1024 ? 1 : 0) + " GB" : c.maxFileMB + " MB";
    $("limits").textContent = "Up to " + big + " per file, " + c.maxFiles + " files per code. Codes last " + c.expireHours + " hours.";
    $("faqTtl").textContent = "Codes expire automatically after " + c.expireHours + " hours, or you can delete yours right away.";
  }).catch(function () {});

  // ----- navigation
  document.querySelectorAll("[data-back]").forEach(function (b) { b.onclick = function () { show("home", false); }; });
  $("home1").onclick = function () { show("home", false); };
  $("retry").onclick = function () { show("home", false); };
  function openAi() { $("aiOff").classList.toggle("hide", !!cfg.ai); show("ai"); }
  $("bAi").onclick = openAi; $("navAi").onclick = openAi; $("heroAi").onclick = openAi;

  // ----- upload files
  var tile = $("dropTile");
  $("file").onchange = function (e) { var f = Array.prototype.slice.call(e.target.files); e.target.value = ""; startUpload(f); };
  ["dragenter", "dragover"].forEach(function (t) { tile.addEventListener(t, function (e) { e.preventDefault(); tile.classList.add("over"); }); });
  ["dragleave", "drop"].forEach(function (t) { tile.addEventListener(t, function (e) { e.preventDefault(); tile.classList.remove("over"); }); });
  tile.addEventListener("drop", function (e) { startUpload(Array.prototype.slice.call(e.dataTransfer.files)); });
  tile.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); $("file").click(); } });

  function putFile(code, token, file, onp) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open("PUT", "/api/upload/" + code);
      x.setRequestHeader("x-token", token);
      x.setRequestHeader("x-filename", encodeURIComponent(file.name));
      x.upload.onprogress = function (e) { if (e.lengthComputable) onp(e.loaded); };
      x.onload = function () {
        var d = {}; try { d = JSON.parse(x.responseText); } catch (e) {}
        if (x.status >= 200 && x.status < 300) resolve(); else reject(new Error(d.error || "Upload failed"));
      };
      x.onerror = function () { reject(new Error("Network error. Check your connection.")); };
      x.send(file);
    });
  }
  async function startUpload(files) {
    if (!files.length) return;
    show("sending", false); $("retry").classList.add("hide"); setMsg($("stat"), "Preparing…"); $("bi").style.width = "0"; $("pct").textContent = "0%";
    var made = null;
    try {
      if (files.length > cfg.maxFiles) throw new Error("Maximum " + cfg.maxFiles + " files at once.");
      var total = 0;
      files.forEach(function (f) { total += f.size; if (f.size > cfg.maxFileMB * 1048576) throw new Error(f.name + " is over " + cfg.maxFileMB + " MB."); });
      made = await api("/api/new", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "files" }) });
      var done = 0;
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        setMsg($("stat"), f.name + " (" + (i + 1) + " of " + files.length + ")");
        await putFile(made.code, made.token, f, function (loaded) {
          var p = total ? Math.min(100, Math.round((done + loaded) / total * 100)) : 100;
          $("bi").style.width = p + "%"; $("pct").textContent = p + "%";
        });
        done += f.size;
      }
      $("bi").style.width = "100%"; $("pct").textContent = "100%";
      finish(made);
    } catch (err) {
      setMsg($("stat"), "Upload failed: " + ((err && err.message) || "try again"), "er");
      $("retry").classList.remove("hide");
      if (made) fetch("/api/share/" + made.code, { method: "DELETE", headers: { "x-token": made.token } }).catch(function () {});
    }
  }

  // ----- send text
  $("bTxt").onclick = function () { $("txt").value = ""; $("n").textContent = "0"; $("send").disabled = true; setMsg($("wmsg"), ""); show("write"); };
  $("txt").oninput = function () { var v = this.value; $("n").textContent = v.length; $("send").disabled = !v.trim(); };
  $("send").onclick = async function () {
    var text = $("txt").value; if (!text.trim()) return;
    if (text.length > cfg.maxText) { setMsg($("wmsg"), "Too long. Maximum " + cfg.maxText + " characters.", "er"); return; }
    $("send").disabled = true; setMsg($("wmsg"), "Sending…");
    try { finish(await api("/api/new", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "text", text: text }) })); }
    catch (e) { setMsg($("wmsg"), "Failed: " + ((e && e.message) || "try again"), "er"); $("send").disabled = false; }
  };

  // ----- done screen
  function finish(made) {
    cur = made;
    $("mycode").textContent = made.code;
    $("exp").textContent = "This code works for " + cfg.expireHours + " hours.";
    $("shareBtn").classList.toggle("hide", !navigator.share);
    show("done", false);
  }
  $("copyCode").onclick = function () { copy(cur.code, "Code copied"); };
  $("copyLink").onclick = function () { copy(shareLink(cur.code), "Link copied"); };
  $("shareBtn").onclick = function () {
    navigator.share({ title: "Student Cheat Code", text: "Open this link and I’ll give you my files. Code: " + cur.code, url: shareLink(cur.code) }).catch(function () {});
  };
  $("del").onclick = async function () {
    if (!cur) return;
    try { await api("/api/share/" + cur.code, { method: "DELETE", headers: { "x-token": cur.token } }); toast("Deleted"); cur = null; show("home", false); }
    catch (e) { toast((e && e.message) || "Couldn’t delete"); }
  };

  // ----- receive
  function clearOut() { $("files").innerHTML = ""; $("out").classList.add("hide"); $("cpt").classList.add("hide"); $("dlAll").classList.add("hide"); $("report").classList.add("hide"); }
  $("bGet").onclick = function () { $("rc").value = ""; clearOut(); setMsg($("rmsg"), ""); show("recv"); };
  $("rc").oninput = function () { this.value = clean(this.value); };
  $("rc").onkeydown = function (e) { if (e.key === "Enter") find(); };
  $("paste").onclick = async function () {
    try {
      var t = await navigator.clipboard.readText();
      var m = String(t || "").match(/[?&]c=([A-Za-z0-9]{6})/);
      $("rc").value = clean(m ? m[1] : t);
      if ($("rc").value.length === 6) find();
    } catch (e) { setMsg($("rmsg"), "Can’t read the clipboard. Type or paste the code in the box.", "er"); }
  };
  $("find").onclick = find;
  $("cpt").onclick = function () { copy($("out").textContent, "Message copied"); };
  var lastFiles = [], lastCode = "";
  $("report").onclick = async function () {
    var reason = window.prompt("Why are you reporting this? (illegal, abusive, private info, other)");
    if (reason === null) return;
    try { await api("/api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: $("rc").value, reason: reason }) }); toast("Thanks, we’ll review it"); }
    catch (e) { toast((e && e.message) || "Couldn’t send report"); }
  };

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function renderFile(code, f) {
    var box = el("div", "file"), url = "/api/preview/" + code + "/" + f.idx;
    if (f.kind === "image") {
      var a = el("a"); a.href = url; a.target = "_blank"; a.rel = "noopener";
      var im = el("img"); im.loading = "lazy"; im.src = url; im.alt = f.name; a.appendChild(im); box.appendChild(a);
    } else if (f.kind === "video") {
      var v = el("video"); v.controls = true; v.preload = "metadata"; v.playsInline = true; v.src = url; box.appendChild(v);
    } else if (f.kind === "audio") {
      var au = el("audio"); au.controls = true; au.preload = "metadata"; au.src = url; box.appendChild(au);
    } else box.appendChild(el("div", "big", f.kind === "pdf" ? "📕" : "📄"));
    var meta = el("div", "meta"), left = el("div");
    left.appendChild(el("div", "nm", f.name)); left.appendChild(el("div", "sz", fmt(f.size)));
    var dl = el("a", "dl", "Download"); dl.href = "/api/download/" + code + "/" + f.idx; dl.setAttribute("download", f.name);
    meta.appendChild(left); meta.appendChild(dl); box.appendChild(meta);
    return box;
  }
  async function find() {
    var code = $("rc").value.trim(); clearOut();
    if (code.length !== 6) { setMsg($("rmsg"), "Enter the 6-character code.", "er"); return; }
    setMsg($("rmsg"), "Looking…");
    try {
      var m = await api("/api/get/" + code);
      if (m.type === "text") {
        setMsg($("rmsg"), "Message received.", "ok"); $("report").classList.remove("hide");
        $("out").textContent = m.text; $("out").classList.remove("hide"); $("cpt").classList.remove("hide");
      } else {
        if (!m.files.length) { setMsg($("rmsg"), "No files yet. The sender may still be uploading. Try again in a moment.", "er"); return; }
        setMsg($("rmsg"), m.files.length + " file" + (m.files.length > 1 ? "s" : "") + " ready.", "ok");
        lastFiles = m.files; lastCode = code; $("report").classList.remove("hide");
        m.files.forEach(function (f) { $("files").appendChild(renderFile(code, f)); });
        if (m.files.length > 1) $("dlAll").classList.remove("hide");
      }
    } catch (e) { setMsg($("rmsg"), (e && e.message) || "Couldn’t fetch. Try again.", "er"); }
  }
  $("dlAll").onclick = function () {
    lastFiles.forEach(function (f, i) {
      setTimeout(function () {
        var a = document.createElement("a"); a.href = "/api/download/" + lastCode + "/" + f.idx; a.download = f.name;
        document.body.appendChild(a); a.click(); a.remove();
      }, i * 600);
    });
  };

  // ----- AI helper
  var aiMsgs = [], aiImg = null, busy = false;
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"); }
  function md(s) {
    var h = esc(s);
    h = h.replace(/```([\s\S]*?)```/g, function (_, c) { return "<pre><code>" + c.replace(/^\w*\n/, "") + "</code></pre>"; });
    h = h.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    h = h.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>");
    h = h.replace(/^#{1,4}\s+(.+)$/gm, "<b>$1</b>");
    h = h.replace(/^[-*]\s+/gm, "• ");
    h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    h = h.replace(/(^|\s)(https?:\/\/[^\s<]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
    return h;
  }
  function addBub(cls) { var b = el("div", "bub " + cls); $("log").appendChild(b); $("log").scrollTop = $("log").scrollHeight; return b; }
  function resizeImg(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var s = Math.min(1, 1600 / Math.max(im.width, im.height)), c = document.createElement("canvas");
        c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var data = c.toDataURL("image/jpeg", 0.88); resolve({ data: data.split(",")[1], preview: data });
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Can’t read that image")); };
      im.src = url;
    });
  }
  $("aiFile").onchange = async function (e) {
    var f = e.target.files[0]; e.target.value = ""; if (!f) return;
    try { aiImg = await resizeImg(f); $("attImg").src = aiImg.preview; $("att").classList.remove("hide"); }
    catch (err) { toast(err.message); }
  };
  $("attX").onclick = function () { aiImg = null; $("att").classList.add("hide"); };
  $("aiIn").oninput = function () { this.style.height = "auto"; this.style.height = Math.min(this.scrollHeight, 140) + "px"; };
  $("aiIn").onkeydown = function (e) { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendAi(); } };
  $("aiSend").onclick = function () { sendAi(); };
  $("aiClear").onclick = function () {
    aiMsgs = []; aiImg = null; $("att").classList.add("hide");
    $("log").innerHTML = ""; addBub("bot").textContent = "Chat cleared. What would you like to ask?"; $("chips").classList.remove("hide");
  };
  document.querySelectorAll(".chip").forEach(function (c) { c.onclick = function () { $("aiIn").value = c.textContent; sendAi(); }; });

  async function sendAi() {
    if (busy) return;
    var text = $("aiIn").value.trim();
    if (!text && !aiImg) return;
    if (!cfg.ai) { $("aiOff").classList.remove("hide"); return; }
    busy = true; $("aiSend").disabled = true; $("chips").classList.add("hide");
    var blocks = [];
    if (aiImg) blocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: aiImg.data } });
    blocks.push({ type: "text", text: text || "What is in this photo? Help me with it." });
    var me = addBub("me");
    if (aiImg) { var pi = el("img"); pi.src = aiImg.preview; pi.alt = ""; me.appendChild(pi); }
    me.appendChild(document.createTextNode(text));
    // keep photos only in the newest message so requests stay small
    aiMsgs = aiMsgs.map(function (m) { return { role: m.role, content: m.content.filter(function (b) { return b.type === "text"; }) }; });
    aiMsgs.push({ role: "user", content: blocks });
    aiMsgs = aiMsgs.slice(-20);
    $("aiIn").value = ""; $("aiIn").style.height = "auto"; aiImg = null; $("att").classList.add("hide");
    var bot = addBub("bot"); bot.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
    try {
      var d = await api("/api/ai", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ messages: aiMsgs }) });
      bot.innerHTML = md(d.reply);
      aiMsgs.push({ role: "assistant", content: [{ type: "text", text: d.reply }] });
    } catch (e) {
      bot.textContent = "Sorry: " + ((e && e.message) || "something went wrong.");
      aiMsgs.pop();
    }
    busy = false; $("aiSend").disabled = false; $("log").scrollTop = $("log").scrollHeight;
  }

  // ----- open a shared link (?c=CODE)
  var q = clean(new URLSearchParams(location.search).get("c") || "");
  if (q.length === 6) { $("rc").value = q; show("recv", true); find(); }
})();
