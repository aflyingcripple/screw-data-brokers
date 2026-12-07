const fs = require("node:fs");
const { chromium, devices } = require("playwright");
const { startServer } = require("./server");

const personas = JSON.parse(fs.readFileSync("/app/personas.json", "utf8"));
const settingsPath = "/config/settings.json";
const runStatePath = "/config/run-state.json";
const runState = fs.existsSync(runStatePath)
  ? JSON.parse(fs.readFileSync(runStatePath, "utf8"))
  : { runningPersona: null, startedAt: null, lastCompletedAt: null, roundPersonas: [], completedPersonas: [] };
runState.roundPersonas ||= [];
runState.completedPersonas ||= [];
let activeContext = null;

async function runPersona(persona) {
  let context = null;
  runState.runningPersona = persona.id;
  runState.startedAt = Date.now();
  fs.writeFileSync(runStatePath, JSON.stringify(runState));

  try {
    context = await chromium.launchPersistentContext(`/data/${persona.id}`, {
      ...devices[persona.device],
      headless: true,
    });
    activeContext = context;
    const page = context.pages()[0] || await context.newPage();
    const sites = [...persona.sites].sort(() => Math.random() - 0.5).slice(0, 2);
    for (const site of sites) {
      if (JSON.parse(fs.readFileSync(settingsPath, "utf8")).enabled === false) break;
      try {
        await page.goto(site, { waitUntil: "domcontentloaded", timeout: 45000 });
        await page.waitForTimeout(4000 + Math.random() * 8000);
      } catch {
        console.log(`Skipped failed site for synthetic profile: ${persona.id}`);
      }
    }
  } finally {
    if (context && activeContext === context) {
      activeContext = null;
      await context.close();
    }
    if (runState.runningPersona === persona.id) {
      if (JSON.parse(fs.readFileSync(settingsPath, "utf8")).enabled !== false) {
        runState.lastCompletedAt = Date.now();
        runState.completedPersonas.push(persona.id);
      }
      runState.runningPersona = null;
      runState.startedAt = null;
      fs.writeFileSync(runStatePath, JSON.stringify(runState));
    }
  }

  console.log(`Finished synthetic browsing session: ${persona.id}`);
}

async function main() {
  runState.runningPersona = null;
  runState.startedAt = null;
  fs.writeFileSync(runStatePath, JSON.stringify(runState));
  const initialSettings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  if (typeof initialSettings.enabled !== "boolean") {
    initialSettings.enabled = true;
    fs.writeFileSync(settingsPath, JSON.stringify(initialSettings, null, 2));
  }
  let lastRunAt = 0;
  startServer(personas, settingsPath, {
    stop: async () => {
      if (activeContext) {
        const context = activeContext;
        activeContext = null;
        await context.close();
      }
    },
    resume: () => {
      lastRunAt = 0;
    },
  }, () => runState);

  while (true) {
    const settings = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
    if (settings.enabled && Date.now() - lastRunAt >= settings.intervalMinutes * 60 * 1000) {
      const roundPersonas = personas.filter(({ id }) => settings.selectedPersonas.includes(id));
      runState.roundPersonas = roundPersonas.map(({ id }) => id);
      runState.completedPersonas = [];
      fs.writeFileSync(runStatePath, JSON.stringify(runState));
      for (const persona of roundPersonas) {
        if (JSON.parse(fs.readFileSync(settingsPath, "utf8")).enabled === false) break;
        await runPersona(persona);
      }
      lastRunAt = Date.now();
    }
    await new Promise((resolve) => setTimeout(resolve, 10000));
  }
}

main();
