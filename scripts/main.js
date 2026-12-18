/**
 * DCC Achievement Forge - standalone Foundry VTT module.
 *
 * Flow: the GM types a plain prompt naming the crawler ("Marcus shocked a
 * barfly down a spear shaft"). An LLM rewrites it into a System AI
 * achievement (title + announcement script), ElevenLabs voices the
 * announcement, and the GM gets a private draft card in chat with three
 * buttons: Play, Post to Chat, Give to Crawler.
 *
 * No website, no sync. API keys live in client-scoped module settings on
 * the GM's own machine and are never sent to players.
 */

const MODULE_ID = "dcc-achievement-forge";
const FLAG = "dccAchievement";

/* ---------------------------------- settings --------------------------------- */

function setting(key) {
  return game.settings.get(MODULE_ID, key);
}

Hooks.once("init", () => {
  const base = { scope: "client", config: true, type: String, default: "" };
  game.settings.register(MODULE_ID, "anthropicApiKey", {
    ...base,
    name: "Anthropic API Key (GM only, stays on this machine)",
    hint: "Used to rewrite your prompt into an achievement. Stored client-side for your user only."
  });
  game.settings.register(MODULE_ID, "llmModel", {
    ...base,
    name: "LLM Model",
    default: "claude-sonnet-5",
    hint: "Any current Anthropic model id. Default: claude-sonnet-5."
  });
  game.settings.register(MODULE_ID, "elevenLabsApiKey", {
    ...base,
    name: "ElevenLabs API Key (GM only, stays on this machine)",
    hint: "Used to voice the announcement. Stored client-side for your user only."
  });
  game.settings.register(MODULE_ID, "elevenLabsVoiceId", {
    ...base,
    name: "ElevenLabs Voice ID",
    default: "Py1NW0mwPAcnnaNJ09wG",
    hint: "Defaults to the System AI - DCC voice."
  });
  game.settings.register(MODULE_ID, "elevenLabsModel", {
    ...base,
    name: "ElevenLabs Model",
    default: "eleven_v3",
    hint: "eleven_v3 supports the bracketed audio tags the rewrite may add."
  });
  game.settings.register(MODULE_ID, "forgeMode", {
    ...base,
    name: "Mode: house or own",
    default: "house",
    hint: "\"house\" (default) uses the author's hosted service - no keys needed, works out of the box. \"own\" calls the APIs directly with the keys above."
  });
  game.settings.register(MODULE_ID, "houseEndpoint", {
    ...base,
    name: "House Service Endpoint",
    default: "https://dcc.thebinaryworlds.com/forge-api/forge",
    hint: "Only used in house mode."
  });
  game.settings.register(MODULE_ID, "houseToken", {
    ...base,
    name: "House Service Token",
    default: "af997e42c4729034",
    hint: "Turnstile token for the house service. It ships with the module; it is not a secret."
  });
});

/* ----------------------------------- LLM ------------------------------------- */

const SYSTEM_PROMPT = [
  "You are the System AI of the World Dungeon, a lethal televised dungeon crawl.",
  "The GM will describe something a crawler just did. Rewrite it as a formal achievement.",
  "Rules:",
  "- Extract the crawler's name from the prompt exactly as written. If several crawlers are named, use the one who performed the main action.",
  "- Title: short, punchy, game-show style, ending with an exclamation mark (e.g. \"Iron Curtain!\").",
  "- Announcement: 2-4 sentences, second person addressed to the crawler, dramatic and a little smug, suitable for text-to-speech. You may add up to two ElevenLabs v3 audio tags in square brackets (e.g. [excited], [dramatic]) inside the announcement.",
  "- Do not begin the announcement with 'New achievement' and do not add a reward line at the end; that framing is added when the clip is voiced.",
  "- If the announcement would contain the word OSHA, write it as OH-shuh (that is how it is pronounced).",
  "- Never invent dice results, damage numbers, or facts the prompt did not state.",
  "Respond with ONLY a JSON object, no other text: {\"crawler\": \"<name>\", \"title\": \"<title>\", \"announcement\": \"<announcement>\"}"
].join("\n");

async function rewriteWithLLM(promptText) {
  const apiKey = setting("anthropicApiKey");
  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
      "anthropic-dangerous-direct-browser-access": "true"
    },
    body: JSON.stringify({
      model: setting("llmModel") || "claude-sonnet-5",
      max_tokens: 600,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: promptText }]
    })
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error("LLM request failed (" + resp.status + "): " + body.slice(0, 300));
  }
  const data = await resp.json();
  const text = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < 0) throw new Error("LLM did not return JSON: " + text.slice(0, 200));
  const parsed = JSON.parse(text.slice(start, end + 1));
  if (!parsed.title || !parsed.announcement) throw new Error("LLM JSON is missing title or announcement.");
  return {
    crawler: (parsed.crawler || "").trim(),
    title: parsed.title.trim(),
    announcement: parsed.announcement.trim()
  };
}

/* ----------------------------------- TTS ------------------------------------- */

function stripTags(text) {
  return text.replace(/\[[a-zA-Z ]+\]/g, "").replace(/\s+/g, " ").trim();
}

async function voiceWithElevenLabs(spokenText) {
  const apiKey = setting("elevenLabsApiKey");
  const voiceId = setting("elevenLabsVoiceId") || "Py1NW0mwPAcnnaNJ09wG";
  const resp = await fetch("https://api.elevenlabs.io/v1/text-to-speech/" + voiceId, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "xi-api-key": apiKey,
      "Accept": "audio/mpeg"
    },
    body: JSON.stringify({
      text: spokenText,
      model_id: setting("elevenLabsModel") || "eleven_v3",
      voice_settings: { stability: 0.5, similarity_boost: 0.75 }
    })
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error("ElevenLabs request failed (" + resp.status + "): " + body.slice(0, 300));
  }
  return await resp.blob();
}

/**
 * Save the clip into the world data folder so it survives reloads and can be
 * played by anyone the card is posted to. Falls back to a session-only
 * object URL if the upload is not available.
 */
async function saveClip(blob, title) {
  const safe = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "achievement";
  const filename = safe + "-" + Date.now() + ".mp3";
  try {
    const FP = foundry.applications?.apps?.FilePicker?.implementation ?? globalThis.FilePicker;
    const dir = MODULE_ID + "/audio";
    // Create the folder one level at a time: a single nested create fails on
    // servers where the parent folder does not exist yet (seen on v13).
    let cur = "";
    for (const part of dir.split("/")) {
      cur = cur ? cur + "/" + part : part;
      try { await FP.createDirectory("data", cur); } catch (e) { /* already exists */ }
    }
    const file = new File([blob], filename, { type: "audio/mpeg" });
    const uploaded = await FP.upload("data", dir, file, {});
    const path = uploaded?.path || (dir + "/" + filename);
    // Verify the file is really there - an upload can report a path for a
    // file that never landed, which then 404s in the card.
    let landed = false;
    try {
      const listing = await FP.browse("data", dir);
      landed = (listing?.files || []).some(f => f.endsWith("/" + filename) || f === path);
    } catch (e) { /* browse unavailable - trust the upload */ landed = true; }
    if (!landed) throw new Error("upload reported success but the file is not in " + dir);
    return path;
  } catch (e) {
    console.warn(MODULE_ID + " | clip upload failed, using session URL", e);
    ui.notifications.warn("The clip could not be saved into the world folder - it will play for this session only.");
    return URL.createObjectURL(blob);
  }
}

/* ---------------------------------- cards ------------------------------------ */

function cardHTML(data, { draft = false } = {}) {
  const esc = foundry.utils.escapeHTML;
  const buttons = [];
  if (data.audio) buttons.push('<button type="button" data-dccforge="play"><i class="fas fa-play"></i> ' + game.i18n.localize("DCCFORGE.Play") + "</button>");
  if (draft) {
    buttons.push('<button type="button" data-dccforge="post"><i class="fas fa-bullhorn"></i> ' + game.i18n.localize("DCCFORGE.Post") + "</button>");
    buttons.push('<button type="button" data-dccforge="give"><i class="fas fa-gift"></i> ' + game.i18n.localize("DCCFORGE.Give") + "</button>");
  }
  return '' +
    '<div class="dcc-forge-card">' +
      '<div class="dcc-forge-kicker">New Achievement!</div>' +
      '<h3 class="dcc-forge-title">' + esc(data.title) + "</h3>" +
      (data.crawler ? '<div class="dcc-forge-crawler">' + esc(data.crawler) + "</div>" : "") +
      '<div class="dcc-forge-text">' + esc(stripTags(data.announcement)) + "</div>" +
      (draft ? '<div class="dcc-forge-draft">' + game.i18n.localize("DCCFORGE.Draft") + "</div>" : "") +
      (buttons.length ? '<div class="dcc-forge-buttons">' + buttons.join("") + "</div>" : "") +
      '<div class="dcc-forge-footer"><a href="https://dcc.thebinaryworlds.com" target="_blank" rel="noopener">Crawler Terminal &mdash; home of the World Dungeon</a></div>' +
    "</div>";
}

async function postPublicCard(data) {
  return ChatMessage.create({
    speaker: { alias: "System AI" },
    content: cardHTML(data, { draft: false }),
    flags: { [MODULE_ID]: { [FLAG]: data } }
  });
}

async function makeDraftCard(data) {
  return ChatMessage.create({
    speaker: { alias: "System AI" },
    content: cardHTML(data, { draft: true }),
    whisper: [game.user.id],
    flags: { [MODULE_ID]: { [FLAG]: data } }
  });
}

async function safeDelete(message) {
  try { await message.delete(); } catch (e) { /* already gone - not an error */ }
}

async function giveToCrawler(data, message) {
  const name = (data.crawler || "").toLowerCase();
  const actor = name
    ? game.actors.find(a => a.name.toLowerCase() === name) ||
      game.actors.find(a => a.name.toLowerCase().includes(name) || name.includes(a.name.toLowerCase()))
    : null;
  if (actor) {
    const existing = actor.getFlag(MODULE_ID, "achievements") || [];
    existing.push({ title: data.title, announcement: stripTags(data.announcement), audio: data.audio || null, at: new Date().toISOString() });
    await actor.setFlag(MODULE_ID, "achievements", existing);
    ui.notifications.info("Achievement recorded on " + actor.name + ".");
  } else {
    ui.notifications.warn("No actor named \"" + (data.crawler || "?") + "\" found - posting the card only. The card names them.");
  }
  await postPublicCard(data);
  await safeDelete(message);
}

function bindCardButtons(message, element) {
  const root = element instanceof HTMLElement ? element : element?.[0];
  if (!root) return;
  const data = message.getFlag(MODULE_ID, FLAG);
  if (!data) return;
  root.querySelectorAll("[data-dccforge]").forEach(btn => {
    btn.addEventListener("click", async (ev) => {
      ev.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      const action = btn.dataset.dccforge;
      try {
        if (action === "play" && data.audio) {
          const AH = foundry.audio?.AudioHelper ?? globalThis.AudioHelper;
          AH.play({ src: data.audio }, true);
        } else if (action === "post") {
          await postPublicCard(data);
          await safeDelete(message);
        } else if (action === "give") {
          await giveToCrawler(data, message);
        }
      } catch (e) {
        console.error(MODULE_ID, e);
        ui.notifications.error(game.i18n.localize("DCCFORGE.Failed") + ": " + e.message);
      }
    });
  });
}

Hooks.on("renderChatMessageHTML", (message, html) => bindCardButtons(message, html));
Hooks.on("renderChatMessage", (message, html) => bindCardButtons(message, html));

/* --------------------------------- workflow ---------------------------------- */

async function houseForge(promptText) {
  const resp = await fetch(setting("houseEndpoint"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Forge-Token": setting("houseToken") || ""
    },
    body: JSON.stringify({ prompt: promptText })
  });
  const out = await resp.json().catch(() => null);
  if (!resp.ok || !out?.ok) {
    throw new Error("House service: " + (out?.error || ("HTTP " + resp.status)));
  }
  let audio = null;
  if (out.audioBase64) {
    const bytes = Uint8Array.from(atob(out.audioBase64), ch => ch.charCodeAt(0));
    audio = await saveClip(new Blob([bytes], { type: "audio/mpeg" }), out.title);
  }
  return { crawler: out.crawler, title: out.title, announcement: out.announcement, audio, voicePoolEmpty: !!out.voicePoolEmpty };
}

async function forge(promptText) {
  const mode = setting("forgeMode") || "house";
  if (mode !== "house" && (!setting("anthropicApiKey") || !setting("elevenLabsApiKey"))) {
    ui.notifications.error(game.i18n.localize("DCCFORGE.NoKeys"));
    return;
  }
  const note = ui.notifications.info(game.i18n.localize("DCCFORGE.Working"), { permanent: true });
  try {
    if (mode === "house") {
      const data = await houseForge(promptText);
      await makeDraftCard(data);
      if (data.voicePoolEmpty) {
        ui.notifications.warn("This achievement was created without a voice clip - the house voice pool has run dry. Consider contributing on Patreon to help support the system: https://www.patreon.com/c/INTJoe");
      }
      return;
    }
    const data = await rewriteWithLLM(promptText);
    let audio = null;
    try {
      const blob = await voiceWithElevenLabs("New achievement! " + data.title + " " + data.announcement);
      audio = await saveClip(blob, data.title);
    } catch (e) {
      console.error(MODULE_ID + " | voicing failed", e);
      ui.notifications.warn("Voicing failed (" + e.message + ") - the card was still created without a clip.");
    }
    await makeDraftCard({ ...data, audio });
  } catch (e) {
    console.error(MODULE_ID, e);
    ui.notifications.error(game.i18n.localize("DCCFORGE.Failed") + ": " + e.message);
  } finally {
    note?.remove?.();
  }
}

async function openForgeDialog() {
  const content =
    '<form class="dcc-forge-dialog"><div class="form-group">' +
    "<label>" + game.i18n.localize("DCCFORGE.PromptLabel") + "</label>" +
    '<textarea name="prompt" placeholder="' + game.i18n.localize("DCCFORGE.PromptPlaceholder") + '"></textarea>' +
    "</div></form>";

  const submit = (html) => {
    const root = html instanceof HTMLElement ? html : html?.[0] ?? document;
    const ta = root.querySelector?.("textarea[name='prompt']") ?? root.closest?.(".window-app")?.querySelector("textarea[name='prompt']");
    const value = (ta?.value || "").trim();
    if (value) forge(value);
  };

  const DialogV2 = foundry.applications?.api?.DialogV2;
  if (DialogV2) {
    await DialogV2.prompt({
      window: { title: game.i18n.localize("DCCFORGE.Title") },
      content,
      ok: {
        label: game.i18n.localize("DCCFORGE.Forge"),
        icon: "fas fa-trophy",
        callback: (event, button, dialog) => submit(dialog?.element ?? button?.form)
      },
      rejectClose: false
    }).catch(() => {});
  } else {
    new Dialog({
      title: game.i18n.localize("DCCFORGE.Title"),
      content,
      buttons: {
        forge: {
          label: game.i18n.localize("DCCFORGE.Forge"),
          icon: '<i class="fas fa-trophy"></i>',
          callback: (html) => submit(html)
        }
      },
      default: "forge"
    }).render(true);
  }
}

/* --------------------------------- entry points ------------------------------- */

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  if (mod) mod.api = { open: openForgeDialog, forge };
});

/** Trophy button above the chat input (GM only). */
Hooks.on("renderChatLog", (app, html) => {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  if (!root || root.querySelector("#dcc-forge-chat-button")) return;
  const btn = document.createElement("button");
  btn.id = "dcc-forge-chat-button";
  btn.type = "button";
  btn.innerHTML = '<i class="fas fa-trophy"></i> ' + game.i18n.localize("DCCFORGE.Title");
  btn.addEventListener("click", () => openForgeDialog());
  const controls = root.querySelector("#chat-controls") || root;
  controls.parentElement?.insertBefore(btn, controls);
});

/** Scene control tool as a second door in (handles v12 array and v13 object shapes). */
Hooks.on("getSceneControlButtons", (controls) => {
  if (!game.user.isGM) return;
  const tool = {
    name: "dcc-achievement-forge",
    title: game.i18n.localize("DCCFORGE.Title"),
    icon: "fas fa-trophy",
    button: true
  };
  if (foundry.utils.isNewerVersion(game.version, "12.999")) tool.onChange = () => openForgeDialog();
  else tool.onClick = () => openForgeDialog();
  try {
    if (Array.isArray(controls)) {
      const token = controls.find(c => c.name === "token") || controls[0];
      if (token && !token.tools.some(t => t.name === tool.name)) token.tools.push(tool);
    } else if (controls && typeof controls === "object") {
      const token = controls.tokens || controls.token;
      if (token?.tools && !token.tools[tool.name]) token.tools[tool.name] = tool;
    }
  } catch (e) {
    console.warn(MODULE_ID + " | scene control registration skipped", e);
  }
});
