# DCC Achievement Forge — Foundry VTT module

![Crawler Terminal logo](logo.png)

## About — in the author's own words

The Dungeon Crawler Carl Achevement Forge was made for the moment something amazing happened at the table that deserves more than a note or forgotten to memory. The Game Master types a short prompt about what happened and the Forge sends it off to the System AI for it to process the details into a achievement right on the spot. After a short time (Based on LLM source) the GM gets a draft card and can send it to the crawler, chat, or play it right there. It works out of the box in house mode with no API keys. In your own-key mode you pick the AI service: Anthropic, OpenAI, or your own compatible endpoint, such as a local model. Example: the prompt "Marcus threw his tire iron straight up through the Headliner's jaw and killed the boss" came back as the voiced achievement "Jaw Dropper!" A quieter moment — "Delia picked the stage-door lock while the band played on" — came back as "Pick of the Litter!"


Type what happened at the table. The LLM rewrites it as a System AI
achievement, ElevenLabs voices it, and you get a private draft card in chat:
**Play** the clip, **Post to Chat** for the whole table, or **Give to
Crawler** to record it on that crawler's actor (matched by the name in your
prompt) and post it.

Standalone: it never talks to the Crawler Terminal or any website. The only
calls it makes are to your chosen LLM provider (Anthropic, OpenAI, or an
OpenAI-compatible endpoint) and the ElevenLabs API, from the GM's own
browser.

## Install

1. Unzip `dcc-achievement-forge.zip` into your Foundry `Data/modules/` folder
   (or copy the `dcc-achievement-forge` folder there). The folder name must
   stay `dcc-achievement-forge`.
2. Restart Foundry, open your world, go to **Manage Modules**, and enable
   **DCC Achievement Forge**.
3. Target: Foundry v12–v13.


## House mode (default) - works out of the box

By default the module runs in **house mode**: it calls the author's hosted
forge service, which holds the API keys server-side and returns the rewritten
achievement and the voiced clip (in the author's System AI voice). No keys,
no setup - install, enable, forge.

House mode is rate-limited and daily-capped, and the author can switch it
off at any time. If you would rather run on your own credits, switch
**Mode** to `own` in the module settings and fill in your own keys as
described below; the module then calls the APIs directly from your machine.

## One-time setup (GM only, own mode)

Open **Settings → Module Settings → DCC Achievement Forge** and fill in:

- **Anthropic API Key** — your own key. It is a client-scoped setting: it is
  stored only in your browser profile on your machine, never in the world
  data and never shown to players.
- **LLM Model** — defaults to `claude-sonnet-5`; any current Anthropic
  model id works.
- **ElevenLabs API Key** — same deal, client-scoped, your machine only.
- **ElevenLabs Voice ID** — defaults to the System AI — DCC voice
  (`Py1NW0mwPAcnnaNJ09wG`).
- **ElevenLabs Model** — defaults to `eleven_v3`.

Nothing is sent anywhere until you forge an achievement. Each forge costs a
small amount of credit with your chosen LLM provider (one short rewrite) and ElevenLabs credit
(one short announcement).

## Choosing your own LLM (own-key mode)

Anthropic is the default, but own mode is not locked to it. The
**Own-Mode LLM Provider** setting in the module settings picks which LLM
rewrites your prompts:

- **Anthropic (Claude)** — uses your **Anthropic API Key** and the
  **LLM Model** setting, exactly as described above.
- **OpenAI** — fill in the **OpenAI API Key** and the **OpenAI Model**
  (defaults to `gpt-4o`). The module calls OpenAI's chat API directly from
  your machine.
- **Custom (OpenAI-compatible endpoint)** — point the module at any server
  that speaks the OpenAI chat API: a local Ollama or LM Studio, or another
  hosted provider. Set the **Custom Base URL** to the API base (for a local
  Ollama that is `http://localhost:11434/v1`); the module appends
  `/chat/completions` to it. Set **Custom Model** to the model id exactly as
  that server names it. The **Custom Endpoint API Key** is optional — many
  local servers need none, so leave it blank unless your endpoint asks for
  one.

Whichever provider you pick, the rewrite prompt and the achievement it
produces are the same, and ElevenLabs still does the voicing. House mode is
unaffected: it always uses the author's hosted service.

## Use

- Click the **Achievement Forge** trophy button above the chat input, or the
  trophy tool in the token scene controls. GMs only.
- Or make a script macro containing:
  `game.modules.get('dcc-achievement-forge').api.open()`
- Write the prompt with the crawler's name in it, e.g.
  *"Steve Dave killed the barfly with a thrown chair."*
- The draft card appears whispered to you. Check the wording and play the
  clip; then Post it or Give it. If the name matches one of your actors, Give
  also stores the achievement on that actor under the module's flags
  (`dcc-achievement-forge.achievements`), where other tooling can read it.

## Clips

Voiced clips are uploaded into your world data under
`dcc-achievement-forge/audio/` so posted cards keep working after a reload.
If the upload is unavailable, the clip falls back to a session-only link and
the card still posts (the play button works until the session ends).

## Support

Found a bug, or have a question or an idea? Open an issue on the GitHub
repo: https://github.com/INTJoe/dcc-achievement-forge/issues

The game this module was built for lives at the Crawler Terminal —
https://dcc.thebinaryworlds.com — the player companion for the World
Dungeon, with crawler sheets, loot boxes, session recaps, and the show
itself.

It helps to include your Foundry version and what you were doing when it
broke — and, if you can, the console line that mentions
`dcc-achievement-forge` (press F12, then the Console tab). That line
usually names the problem outright.

Support is best-effort by the author. House mode runs on the author's own
credits, so it is rate-limited and can be paused if it is abused.
