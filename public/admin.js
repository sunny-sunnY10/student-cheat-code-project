(function () {
  "use strict";
  var $ = function (i) { return document.getElementById(i); };
  function call(url, method) {
    return fetch(url, { method: method || "GET", headers: { "x-admin-key": $("key").value } }).then(function (r) {
      return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "Failed"); return d; });
    });
  }
  function del(code) {
    $("dmsg").className = "msg"; $("dmsg").textContent = "Deleting…";
    call("/api/admin/share/" + code.toUpperCase(), "DELETE").then(function () {
      $("dmsg").className = "msg ok"; $("dmsg").textContent = "Deleted " + code.toUpperCase();
      if ($("tbl").classList.contains("hide") === false) load();
    }).catch(function (e) { $("dmsg").className = "msg er"; $("dmsg").textContent = e.message; });
  }
  function load() {
    $("info").className = "msg"; $("info").textContent = "Loading…";
    call("/api/admin/reports").then(function (d) {
      $("info").textContent = "Storage used: " + d.usedMB + " MB of " + d.maxGB + " GB. Reports: " + d.reports.length;
      var tb = $("rows"); tb.innerHTML = "";
      d.reports.forEach(function (r) {
        var tr = document.createElement("tr");
        [new Date(r.time).toLocaleString(), r.code, r.reason || "(no reason)"].forEach(function (t) { var td = document.createElement("td"); td.textContent = t; tr.appendChild(td); });
        var td = document.createElement("td");
        if (r.exists) { var b = document.createElement("button"); b.className = "btn danger"; b.style.margin = "0"; b.textContent = "Delete"; b.onclick = function () { del(r.code); }; td.appendChild(b); }
        else td.textContent = "gone";
        tr.appendChild(td); tb.appendChild(tr);
      });
      $("tbl").classList.toggle("hide", !d.reports.length);
    }).catch(function (e) { $("info").className = "msg er"; $("info").textContent = e.message; $("tbl").classList.add("hide"); });
  }
  $("load").onclick = load;
  $("del").onclick = function () { var c = $("rm").value.trim(); if (c.length === 6) del(c); else { $("dmsg").className = "msg er"; $("dmsg").textContent = "Enter the 6-character code."; } };
})();
