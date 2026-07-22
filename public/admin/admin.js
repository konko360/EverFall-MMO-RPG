"use strict";
(() => {
  // src/admin-client/main.ts
  var TOKEN_KEY = "everfall.adminToken";
  var $ = (id) => {
    const element = document.getElementById(id);
    if (!element) throw new Error(`Missing #${id}`);
    return element;
  };
  var login = $("admin-login");
  var consoleRoot = $("admin-console");
  var loginForm = $("admin-login-form");
  var loginToken = $("admin-token");
  var loginError = $("login-error");
  var notice = $("admin-notice");
  var dialog = $("mutation-dialog");
  var mutationForm = $("mutation-form");
  var mutationTitle = $("mutation-title");
  var mutationDescription = $("mutation-description");
  var mutationReason = $("mutation-reason");
  var muteDuration = $("mute-duration");
  var muteDurationLabel = $("mute-duration-label");
  var resetConfirmation = $("database-reset-confirmation");
  var resetConfirmationLabel = $("database-reset-label");
  var pending = null;
  var pendingLabel = "";
  function adminToken() {
    return sessionStorage.getItem(TOKEN_KEY);
  }
  function setNotice(message) {
    notice.textContent = message;
  }
  function escape(value) {
    const node = document.createElement("span");
    node.textContent = value;
    return node.innerHTML;
  }
  function formatTime(value) {
    return new Date(value).toLocaleString();
  }
  async function api(path, method = "GET", body) {
    const token = adminToken();
    if (!token) throw new Error("\u8BF7\u5148\u8F93\u5165\u7BA1\u7406\u4EE4\u724C\u3002");
    const response = await fetch(`/admin/api/${path}`, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      ...body ? { body: JSON.stringify(body) } : {}
    });
    if (response.status === 401) {
      sessionStorage.removeItem(TOKEN_KEY);
      showLogin("\u4EE4\u724C\u65E0\u6548\u6216\u5DF2\u5931\u6548\uFF0C\u8BF7\u91CD\u65B0\u8F93\u5165\u3002");
      throw new Error("unauthorized");
    }
    const data = await response.json();
    if (!response.ok || data.ok === false) throw new Error(data.error ?? `\u8BF7\u6C42\u5931\u8D25 (${response.status})`);
    return data;
  }
  function showLogin(message = "") {
    login.hidden = false;
    consoleRoot.hidden = true;
    loginError.textContent = message;
    loginToken.focus();
  }
  function showConsole() {
    login.hidden = true;
    consoleRoot.hidden = false;
    loginError.textContent = "";
  }
  function confirmMutation(label, description, action, options = {}) {
    pending = action;
    pendingLabel = label;
    mutationTitle.textContent = label;
    mutationDescription.textContent = description;
    mutationReason.value = "";
    muteDuration.hidden = !options.mute;
    muteDurationLabel.hidden = !options.mute;
    resetConfirmation.hidden = !options.reset;
    resetConfirmationLabel.hidden = !options.reset;
    resetConfirmation.value = "";
    dialog.showModal();
    mutationReason.focus();
  }
  async function runConfirmedMutation() {
    if (!pending) return;
    if (!mutationReason.value.trim()) {
      mutationReason.setCustomValidity("\u8BF7\u586B\u5199\u64CD\u4F5C\u539F\u56E0\u3002");
      mutationReason.reportValidity();
      return;
    }
    mutationReason.setCustomValidity("");
    if (!resetConfirmation.hidden && resetConfirmation.value !== "RESET") {
      resetConfirmation.setCustomValidity("\u8BF7\u8F93\u5165\u5B8C\u5168\u5339\u914D\u7684 RESET\u3002");
      resetConfirmation.reportValidity();
      return;
    }
    resetConfirmation.setCustomValidity("");
    const action = pending;
    pending = null;
    try {
      setNotice(`\u6B63\u5728\u6267\u884C\uFF1A${pendingLabel}\u2026`);
      await action();
      dialog.close();
      setNotice(`${pendingLabel}\u5DF2\u5B8C\u6210\u3002`);
      await refreshAll();
    } catch (error) {
      pending = action;
      setNotice(error instanceof Error ? error.message : "\u64CD\u4F5C\u5931\u8D25\u3002");
    }
  }
  function renderPlayers(players) {
    const root = $("online-players");
    root.className = players.length ? "rows" : "rows empty";
    root.innerHTML = players.length ? players.map((player) => `<article class="row"><div><strong>${escape(player.nickname)}</strong> <small>${escape(player.memberId)}</small><br><small>${escape(player.classId)} \xB7 ${escape(player.zone)} \xB7 Lv.${player.level} \xB7 ${formatTime(player.connectedAt)}</small></div><div class="row-actions"><button data-player-action="kick" data-member-id="${escape(player.memberId)}">\u8E22\u51FA\u2026</button></div></article>`).join("") : "\u6682\u65E0\u5728\u7EBF\u73A9\u5BB6\u3002";
  }
  function renderMembers(members) {
    const root = $("members");
    root.className = members.length ? "rows" : "rows empty";
    root.innerHTML = members.length ? members.map((member) => {
      const muteState = member.mute ? `\u81F3 ${formatTime(member.mute.expiresAt)}` : "\u6B63\u5E38";
      const banState = member.ban ? "\u5DF2\u5C01\u7981" : "\u6B63\u5E38";
      const muteAction = member.mute ? "unmute" : "mute";
      const banAction = member.ban ? "unban" : "ban";
      return `<article class="member-row" data-member-id="${escape(member.memberId)}">
      <div class="member-field"><strong>${escape(member.nickname)}</strong></div>
      <div class="member-field muted">${member.accountId ? escape(member.accountId) : "\u2014"}</div>
      <div class="member-field member-id">${escape(member.memberId)}</div>
      <div class="member-action"><small>${muteState}</small><button data-member-action="${muteAction}">${member.mute ? "\u89E3\u9664\u7981\u8A00" : "\u7981\u8A00"}</button></div>
      <div class="member-action"><small>${banState}</small><button data-member-action="${banAction}" class="${member.ban ? "" : "danger-outline"}">${member.ban ? "\u89E3\u9664\u5C01\u7981" : "\u5C01\u7981"}</button></div>
    </article>`;
    }).join("") : "\u672A\u627E\u5230\u5339\u914D\u6210\u5458\u3002";
  }
  function renderAudit(audit) {
    const root = $("audit-log");
    root.className = audit.length ? "rows" : "rows empty";
    root.innerHTML = audit.length ? audit.map((entry) => `<article class="row"><div><span class="audit-action">${escape(entry.action)}</span> ${entry.target ? `<small>${escape(entry.target)}</small>` : ""}<br><small>${formatTime(entry.at)}${entry.reason ? ` \xB7 ${escape(entry.reason)}` : ""}</small></div></article>`).join("") : "\u6682\u65E0\u64CD\u4F5C\u8BB0\u5F55\u3002";
  }
  async function refreshSummary() {
    const data = await api("summary");
    $("summary-players").textContent = String(data.players);
    $("summary-connections").textContent = String(data.connections);
    $("summary-accounts").textContent = data.totalAccounts === void 0 ? "\u2014" : String(data.totalAccounts);
    $("summary-round").textContent = `#${data.round.roundId} \xB7 ${data.round.phase}`;
    $("summary-persistence").textContent = Object.values(data.persistence).every(Boolean) ? "\u6B63\u5E38" : "\u6CE8\u610F";
    $("connection-status").textContent = "\u5DF2\u8FDE\u63A5\u672C\u5730\u670D\u52A1";
  }
  async function refreshPlayers() {
    renderPlayers((await api("players")).players);
  }
  async function refreshAudit() {
    renderAudit((await api("audit")).audit);
  }
  async function refreshMembers() {
    renderMembers((await api(`members?q=${encodeURIComponent($("member-query").value.trim())}`)).members);
  }
  async function refreshAll() {
    await Promise.all([refreshSummary(), refreshPlayers(), refreshAudit(), refreshMembers()]);
  }
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    sessionStorage.setItem(TOKEN_KEY, loginToken.value.trim());
    try {
      await refreshAll();
      showConsole();
      setNotice("\u7BA1\u7406\u53F0\u5DF2\u5C31\u7EEA\u3002");
    } catch (error) {
      if (adminToken()) loginError.textContent = error instanceof Error ? error.message : "\u65E0\u6CD5\u8FDE\u63A5\u7BA1\u7406\u63A5\u53E3\u3002";
    }
  });
  $("admin-logout").addEventListener("click", () => {
    sessionStorage.removeItem(TOKEN_KEY);
    showLogin();
  });
  $("member-search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void refreshMembers();
  });
  document.querySelectorAll("[data-refresh]").forEach((button) => button.addEventListener("click", () => {
    const target = button.dataset.refresh;
    void (target === "players" ? refreshPlayers() : refreshAudit());
  }));
  $("announcement-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const message = $("announcement-message").value.trim();
    if (!message) return;
    confirmMutation("\u53D1\u9001\u5168\u670D\u516C\u544A", "\u516C\u544A\u5C06\u7ACB\u5373\u5E7F\u64AD\u7ED9\u5168\u90E8\u5728\u7EBF\u73A9\u5BB6\u3002", async () => {
      await api("announce", "POST", { message });
      $("announcement-message").value = "";
    });
  });
  $("online-players").addEventListener("click", (event) => {
    const button = event.target.closest("[data-player-action]");
    if (!button) return;
    const id = button.dataset.memberId;
    confirmMutation("\u8E22\u51FA\u5728\u7EBF\u73A9\u5BB6", `\u5C06\u7ACB\u5373\u65AD\u5F00 ${id} \u7684\u5F53\u524D\u8FDE\u63A5\u3002`, () => api(`players/${id}/kick`, "POST", { reason: mutationReason.value.trim() }).then(() => void 0));
  });
  $("members").addEventListener("click", (event) => {
    const button = event.target.closest("[data-member-action]");
    const row = event.target.closest("[data-member-id]");
    if (!button || !row) return;
    const id = row.dataset.memberId;
    const action = button.dataset.memberAction;
    const labels = { mute: "\u7981\u8A00\u6210\u5458", unmute: "\u89E3\u9664\u7981\u8A00", ban: "\u5C01\u7981\u6210\u5458", unban: "\u89E3\u9664\u5C01\u7981" };
    confirmMutation(labels[action], `\u5C06\u5BF9 ${id} \u6267\u884C\u6B64\u64CD\u4F5C\uFF0C\u539F\u56E0\u4F1A\u5199\u5165\u5BA1\u8BA1\u8BB0\u5F55\u3002`, () => {
      const payload = action === "mute" ? { durationMs: Number(muteDuration.value), reason: mutationReason.value.trim() } : { reason: mutationReason.value.trim() };
      return api(`members/${id}/${action}`, "POST", payload).then(() => void 0);
    }, { mute: action === "mute" });
  });
  document.querySelectorAll("[data-mutation]").forEach((button) => button.addEventListener("click", () => {
    if (button.dataset.mutation === "round-reset") confirmMutation("\u91CD\u7F6E\u5F53\u524D\u56DE\u5408", "\u5F53\u524D\u4E16\u754C\u56DE\u5408\u5C06\u7ACB\u5373\u5F00\u59CB\u65B0\u7684\u5468\u671F\uFF1B\u539F\u56E0\u4F1A\u5199\u5165\u5BA1\u8BA1\u8BB0\u5F55\u3002", () => api("round/reset", "POST", { reason: mutationReason.value.trim() }).then(() => void 0));
    else confirmMutation("\u6E05\u7A7A\u53EF\u73A9\u6570\u636E\u5E93", "\u8FD9\u4F1A\u5220\u9664\u5141\u8BB8\u8303\u56F4\u5185\u7684\u53EF\u73A9\u6570\u636E\u3001\u65AD\u5F00\u6240\u6709\u73A9\u5BB6\uFF0C\u4E14\u4E0D\u53EF\u6062\u590D\u3002", () => api("database/reset", "POST", { confirmation: "RESET", reason: mutationReason.value.trim() }).then(() => void 0), { reset: true });
  }));
  $("mutation-cancel").addEventListener("click", () => {
    pending = null;
    dialog.close();
  });
  mutationForm.addEventListener("submit", (event) => {
    event.preventDefault();
    void runConfirmedMutation();
  });
  if (adminToken()) {
    void refreshAll().then(() => {
      showConsole();
      setNotice("\u7BA1\u7406\u53F0\u5DF2\u5C31\u7EEA\u3002");
    }).catch(() => void 0);
  } else showLogin();
})();
//# sourceMappingURL=admin.js.map
