# Archipelago

Connection, checks, goals, YAML and APWorld.

## Starting points

ap-client.js, ap-game.js, ap-ui.js, apworld/. Bare filenames refer to client/src/overlay.

Keep seed and slot progress isolated from free play. Never log server passwords.

## Verification

From client, run `node tools/test-yaml.js` as a baseline. Record the relevant functional checks separately. Follow [team rules](../../AGENTS.md) and append evidence to the Archipelago journal in Anytype.

## Handoff at 4139b11

Test reconnect with a restricted slot and return to local play.
