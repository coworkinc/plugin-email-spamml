# plugin-email-spamml

A [Mailflare](https://github.com/coworkinc/mailflare) plugin that lets [spamml](https://github.com/coworkinc/spamml), a small local spam and phishing model, help the spam filter judge incoming mail. Nothing leaves your server.

List it in Mailflare's `mailflare.config.json`; the build downloads it:

```json
{ "plugins": { "email-spamml": "0.1.0" } }
```

It needs a Mailflare with plugin SDK 1.1.0 or newer (the `email:spamSignals` hook).

## Modes

- **observe** (default): mail is scored and counted. The spam score does not change.
- **score**: the model also adds to the spam score.

| Model says | Points |
| --- | --- |
| Flagged | +40 |
| Probability 0.5 or more | +25 |
| Probability 0.02 or less | -8 |
| Anything else | 0 |

It never rejects or deletes mail. On its own, +40 is below the point where mail moves to Spam.

## See the counts and change the mode

There is no settings screen yet. As the primary admin, or with an API key with the `plugins` scope:

```bash
curl -H "Authorization: Bearer $KEY" https://your-mailflare/api/plugins/email-spamml/settings
curl -X PUT -H "Authorization: Bearer $KEY" -d '{"mode":"score"}' https://your-mailflare/api/plugins/email-spamml/settings
```

The counts are numbers per day (total, flagged, suspicious, unsure, ordinary, phishing), with nothing about any message. In observe mode this is the only record: use it to see how often the model would have acted before you turn scoring on. Mail arriving at the same moment can make a count slightly low.

## The model

`src/model` is a copy of a released [spamml](https://github.com/coworkinc/spamml) model (MIT, see its `LICENSE` and `NOTICE`), so the plugin needs nothing else installed. Do not edit it. To take a newer release:

```bash
node scripts/update-model.mjs v0.1.0
```

## Size

The model adds about 2.5 MB to the server bundle (844 KB compressed). Check your Cloudflare plan's Worker size limit.

## Work on it

Clone into `extensions/plugin-email-spamml` of a Mailflare checkout. Tests run from Mailflare's folder with `npm test`.
