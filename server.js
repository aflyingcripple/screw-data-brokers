const fs = require("node:fs");
const http = require("node:http");

const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Screw Data Brokers</title>
<style>
body{font:16px system-ui,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;background:#101820;color:#edf2f4}
fieldset{border:1px solid #52606d;border-radius:8px;margin:20px 0;padding:16px}
label{display:block;padding:6px 0}
input[type=number]{width:100px;padding:8px}
button{padding:10px 18px;cursor:pointer}
#personas{columns:2}
#run-list{max-height:360px;overflow:auto}
#status{min-height:1.5em}
</style>
</head>
<body>
<h1>Screw Data Brokers</h1>
<p>It visits public websites as made-up people with odd interests, hoping to make advertising profiles less accurate.</p>
<label>Interval between rounds (hours)
<input id="interval" type="number" min="1" max="168" step="1">
</label>
<fieldset><legend>Personas run each round</legend><div id="personas"></div></fieldset>
<button id="save">Save settings</button>
<button id="stop">Pause Runners</button>
<button id="resume">Resume now</button>
<p id="status"></p>
<p id="runner-status">Runner status: idle</p>
<p id="last-completed">Last run completed: never</p>
<fieldset><legend>Persona progress this round</legend><ol id="run-list"></ol></fieldset>
<script>
const status = document.getElementById("status");
async function load() {
  const [personas, settings] = await Promise.all([
    fetch("/api/personas").then((res) => res.json()),
    fetch("/api/settings").then((res) => res.json())
  ]);
  status.textContent = settings.enabled ? "Running" : "Stopped";
  document.getElementById("interval").value = settings.intervalMinutes / 60;
  for (const persona of personas) {
    const label = document.createElement("label");
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = persona.id;
    checkbox.checked = settings.selectedPersonas.includes(persona.id);
    label.append(checkbox, " ", persona.id.replaceAll("-", " "));
    document.getElementById("personas").append(label);
  }
}
document.getElementById("save").addEventListener("click", async () => {
  const res = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      intervalMinutes: Number(document.getElementById("interval").value) * 60,
      selectedPersonas: [...document.querySelectorAll("#personas input:checked")].map((input) => input.value),
      enabled: (await fetch("/api/settings").then((response) => response.json())).enabled
    })
  });
  const result = await res.json();
  status.textContent = result.ok ? "Saved. Changes apply to the next round." : result.error;
});
async function setEnabled(enabled) {
  const settings = await fetch("/api/settings").then((response) => response.json());
  const res = await fetch("/api/settings", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...settings, enabled })
  });
  const result = await res.json();
  status.textContent = result.ok ? (enabled ? "Running; starting a round now." : "Stopped; current browser session cancelled.") : result.error;
}
document.getElementById("stop").addEventListener("click", () => setEnabled(false));
document.getElementById("resume").addEventListener("click", () => setEnabled(true));
async function refreshRunnerStatus() {
  const state = await fetch("/api/status").then((response) => response.json());
  if (state.runningPersona && state.startedAt) {
    const elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
    const hours = Math.floor(elapsed / 3600);
    const minutes = Math.floor((elapsed % 3600) / 60);
    const seconds = elapsed % 60;
    document.getElementById("runner-status").textContent = \`Runner status: running \${state.runningPersona} — \${hours}h \${minutes}m \${seconds}s elapsed\`;
  } else {
    document.getElementById("runner-status").textContent = "Runner status: idle";
  }
  document.getElementById("last-completed").textContent = state.lastCompletedAt
    ? \`Last run completed: \${new Date(state.lastCompletedAt).toLocaleString()}\`
    : "Last run completed: never";
  const list = document.getElementById("run-list");
  list.replaceChildren();
  for (const id of state.roundPersonas) {
    const item = document.createElement("li");
    const icon = state.completedPersonas.includes(id) ? "✓" : state.runningPersona === id ? "▶" : "○";
    item.textContent = \`\${icon} \${id.replaceAll("-", " ")}\`;
    list.append(item);
  }
}
load();
refreshRunnerStatus();
setInterval(refreshRunnerStatus, 1000);
</script>
</body>
</html>`;

function respond(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(data));
}

function startServer(personas, settingsPath, controls, getRunState) {
  http.createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(page);
      return;
    }

    if (req.method === "GET" && req.url === "/api/personas") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(personas.map(({ id }) => ({ id }))));
      return;
    }

    if (req.method === "GET" && req.url === "/api/settings") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(fs.readFileSync(settingsPath, "utf8"));
      return;
    }

    if (req.method === "GET" && req.url === "/api/status") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify(getRunState()));
      return;
    }

    if (req.method === "PUT" && req.url === "/api/settings") {
      let body = "";
      for await (const chunk of req) body += chunk;
      let settings;
      try {
        settings = JSON.parse(body);
      } catch {
        respond(res, 400, { ok: false, error: "Invalid JSON." });
        return;
      }
      const knownPersonas = new Set(personas.map(({ id }) => id));
      const selectedPersonas = [...new Set(settings.selectedPersonas)];
      if (
        !Number.isInteger(settings.intervalMinutes) ||
        settings.intervalMinutes < 5 ||
        settings.intervalMinutes > 10080 ||
        typeof settings.enabled !== "boolean" ||
        selectedPersonas.length === 0 ||
        selectedPersonas.some((id) => !knownPersonas.has(id))
      ) {
        respond(res, 400, { ok: false, error: "Choose valid interval and at least one persona." });
        return;
      }
      const previousSettings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
      fs.writeFileSync(settingsPath, JSON.stringify({ enabled: settings.enabled, intervalMinutes: settings.intervalMinutes, selectedPersonas }, null, 2));
      if (previousSettings.enabled && !settings.enabled) await controls.stop();
      if (!previousSettings.enabled && settings.enabled) controls.resume();
      respond(res, 200, { ok: true, enabled: settings.enabled });
      return;
    }

    respond(res, 404, { ok: false });
  }).listen(6969, "0.0.0.0");
}

module.exports = { startServer };
