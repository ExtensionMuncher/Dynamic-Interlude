# Dynamic Interlude

Dynamic Interlude is a standalone SillyTavern extension for brief, player-controlled reactions **inside an assistant response**. When a scene reaches a natural micro-beat, the model can pause the current action, ask for one quick reaction, and then continue from the same point without turning the pause into a full scene break.

It is designed for moments such as a character reaching for the player, asking a tiny question mid-action, revealing something that invites an immediate response, or giving the player a split-second chance to react before the larger action continues.

## Requirements

- SillyTavern 1.19.0
- A model and connection profile that support SillyTavern function tools
- No required companion extensions

## How it works

1. The model writes everything that happens before the pause.
2. It calls the stealth function tool `request_dynamic_interlude` with a concise player-facing cue.
3. Dynamic Interlude opens a native SillyTavern popup for the player's reaction.
4. The player can submit a reaction, skip the reaction, or minimize the popup.
5. SillyTavern immediately continues the interrupted action using the appropriate continuation path.

The model is instructed to use the tool only for short, in-the-moment reactions. It is not intended to end an ordinary response, hand over an entire scene, or replace a normal user turn.

## Player controls

- **Send Interlude** stores the reaction as a genuine, compact user-role message and starts a fresh assistant continuation.
- **Skip & Continue** adds no artificial user message and resumes the interrupted assistant message through SillyTavern's native Continue path.
- **Minimize** preserves the pending interlude and its draft. Use the floating **Tap to respond** control—or tap the locked composer—to reopen it.

The extension settings panel also provides:

- **Test interlude popup** to preview the interaction against the current assistant message.
- **Clear pending interlude** to recover from an obsolete or unwanted pending prompt.

## Chat history and model context

A submitted reaction is stored in real chat history as a user-role message:

```text
ASSISTANT: interrupted prose—
USER:      brief interlude reaction
ASSISTANT: —seamless continuation
```

The reaction is tagged as a Dynamic Interlude message for compact display, but its model-visible content remains exactly what the player wrote. It does not emit SillyTavern's ordinary `MESSAGE_SENT` event, so cadence-driven extensions are not triggered halfway through the interrupted action. Later history scans can still read the reaction as ordinary user-authored evidence.

For the continuation immediately after a submitted reaction, Dynamic Interlude adds a temporary depth-zero system instruction that tells the model to resume without restarting, recapping, or speaking for the player. The instruction is removed after generation.

## Visible tool-call record

The tool remains stealth because a normal non-stealth tool result would make SillyTavern perform its own follow-up generation while the player is still responding. Dynamic Interlude instead places a collapsible **Tool calls: Dynamic Interlude** record under the interrupted assistant message.

The record shows the tool name, model-written cue, and result. It remains visible after sending, skipping, reloading, or re-rendering the chat. It is stored in the interrupted assistant message's metadata—not its text—so it does not create a new chat entry, alter message indices, or enter the model prompt. Model-written text is rendered as plain text rather than HTML.

## Installation

1. Download the ZIP from the latest GitHub release.
2. Extract it into your SillyTavern user extensions directory:

   ```text
   SillyTavern/data/<your-user>/extensions/Dynamic-Interlude/
   ```

3. Confirm that the final path contains `Dynamic-Interlude/manifest.json` directly.
4. Restart SillyTavern and refresh the browser.

## Troubleshooting

- **The tool never appears:** confirm that the extension is enabled and the active model/connection supports function tools, then restart SillyTavern.
- **A minimized prompt seems missing:** tap the **Tap to respond** control or the locked composer.
- **A stale prompt blocks the composer:** use **Clear pending interlude** in the extension settings.
- **Continuation fails:** verify that the active backend is connected, then reopen the interlude and try again. A retry reuses the existing interlude message instead of creating a duplicate.

## License

See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md).
