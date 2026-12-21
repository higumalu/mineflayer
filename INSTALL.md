# mineflayer for Minecraft Java 26.4.1 (protocol 779): install

This branch (`higumalu/mineflayer#mc-26.4.1`) lets a mineflayer bot connect to a
26.4.1 server natively, with no ViaVersion translation. It depends on six other
forks, all on a branch called `mc-26.4.1`:

| package name (npm) | fork |
| --- | --- |
| `mineflayer` | https://github.com/higumalu/mineflayer/tree/mc-26.4.1 |
| `minecraft-protocol` | https://github.com/higumalu/node-minecraft-protocol/tree/mc-26.4.1 |
| `minecraft-data` | https://github.com/higumalu/node-minecraft-data/tree/mc-26.4.1 (bundles https://github.com/higumalu/minecraft-data/tree/mc-26.4.1) |
| `prismarine-chunk` | https://github.com/higumalu/prismarine-chunk/tree/mc-26.4.1 |
| `prismarine-item` | https://github.com/higumalu/prismarine-item/tree/mc-26.4.1 |
| `prismarine-physics` | https://github.com/higumalu/prismarine-physics/tree/mc-26.4.1 |
| `prismarine-windows` | https://github.com/higumalu/prismarine-windows/tree/mc-26.4.1 |

## Install

Requirements: Node.js 18 or newer (tested with 24.22), npm 9 or newer (tested with 11.19),
and `git` on PATH. An SSH key for GitHub is optional: without one, npm downloads the
GitHub tarballs over HTTPS.

Run these in the bot's project folder (the one with its `package.json`):

```sh
# 1. Install mineflayer and the forked libraries it needs
npm install github:higumalu/mineflayer#mc-26.4.1 github:higumalu/node-minecraft-data#mc-26.4.1 github:higumalu/node-minecraft-protocol#mc-26.4.1 github:higumalu/prismarine-chunk#mc-26.4.1 github:higumalu/prismarine-item#mc-26.4.1 github:higumalu/prismarine-physics#mc-26.4.1 github:higumalu/prismarine-windows#mc-26.4.1 mineflayer-pathfinder

# 2. Make every package (including mineflayer-pathfinder) use the forks
npm pkg set "overrides.minecraft-data=\$minecraft-data" "overrides.minecraft-protocol=\$minecraft-protocol" "overrides.prismarine-chunk=\$prismarine-chunk" "overrides.prismarine-item=\$prismarine-item" "overrides.prismarine-physics=\$prismarine-physics" "overrides.prismarine-windows=\$prismarine-windows"
npm install
```

On Windows PowerShell, use single quotes in step 2 so `$` is not expanded:
`npm pkg set 'overrides.minecraft-data=$minecraft-data' ...`

The first install takes 2-3 minutes because `minecraft-data` is a large tarball (it contains
the data for every Minecraft version).

After the install, `package.json` has these sections. You can also paste them in by hand
and run `npm install`:

```json
{
  "dependencies": {
    "minecraft-data": "github:higumalu/node-minecraft-data#mc-26.4.1",
    "minecraft-protocol": "github:higumalu/node-minecraft-protocol#mc-26.4.1",
    "mineflayer": "github:higumalu/mineflayer#mc-26.4.1",
    "mineflayer-pathfinder": "^2.4.5",
    "prismarine-chunk": "github:higumalu/prismarine-chunk#mc-26.4.1",
    "prismarine-item": "github:higumalu/prismarine-item#mc-26.4.1",
    "prismarine-physics": "github:higumalu/prismarine-physics#mc-26.4.1",
    "prismarine-windows": "github:higumalu/prismarine-windows#mc-26.4.1"
  },
  "overrides": {
    "minecraft-data": "$minecraft-data",
    "minecraft-protocol": "$minecraft-protocol",
    "prismarine-chunk": "$prismarine-chunk",
    "prismarine-item": "$prismarine-item",
    "prismarine-physics": "$prismarine-physics",
    "prismarine-windows": "$prismarine-windows"
  }
}
```

The `overrides` block is required. npm ignores the overrides inside mineflayer's own
`package.json` once mineflayer is installed as a dependency, so without this block
`mineflayer-pathfinder` can pull in the npm releases of `prismarine-item` or
`prismarine-physics`, which do not know 26.4.

### Check the install

```sh
npm ls minecraft-data minecraft-protocol prismarine-item prismarine-physics
node -e "console.log(require('minecraft-data')('26.4.1').version.version)"   # prints 779
```

Every `minecraft-data`, `prismarine-item` and `prismarine-physics` in the `npm ls` tree must
show `deduped` or a `git+...higumalu...` URL.

### Bot code

Set the version explicitly:

```js
const bot = mineflayer.createBot({ host, port, username: 'HermesBot', version: '26.4.1', auth: 'microsoft' })
```

Use `auth: 'offline'` only for servers with `online-mode=false`.

### Update later

`npm install` keeps the commits recorded in `package-lock.json`. To fetch the newest commits from the
`mc-26.4.1` branches, delete the lock file and `node_modules`, then install again:

```sh
rm -rf node_modules package-lock.json
npm install
```

## What was tested

Tested on 2026-12-21 against the official 26.4.1 vanilla server jar
(sha1 `20079a472e74225dc17f924ae69eb7710b372f58`) on localhost, with `online-mode=false`, using
`examples/smoke-26.4.1/test-bot.js`. All checks passed:

- login and spawn (protocol 779)
- chat: the bot's message came back from the server
- stayed connected 6.2 minutes and answered 24 keep_alive packets, with no packet parse errors in about 150,000 packets
- walked about 15 blocks with mineflayer-pathfinder 2.4.5; the server reported the same position
- dug a grass block (the server reports air), picked up the dirt (`playerCollect`), and the inventory slot update arrived
- placed the dirt back (the server reports dirt at that spot)
- died (drowned) and respawned automatically

The protocol round-trip tests in node-minecraft-protocol (`test/packetTest.js`, the 26.4 reference
fixtures) also pass for 26.4 and 26.4.1.

To repeat the smoke test against your own local test server (with RCON enabled on 25598 and
password `localtest`, see `rcon.js`):

```sh
node examples/smoke-26.4.1/test-bot.js 127.0.0.1 25565 6
```

## Known limitations

- **Microsoft (online-mode) login was not tested.** The local test server ran with
  `online-mode=false`. 26.4 changed the login encryption handshake. node-minecraft-protocol
  implements it (PrismarineJS/node-minecraft-protocol#1561), but it was only checked against
  vanilla here without encryption. If the real server uses `online-mode=true`, test the login
  first.
- **Fabric servers were not tested.** Only the vanilla server was tested. A Fabric server that
  requires client-side mods or Fabric registry sync can refuse a vanilla client, mineflayer
  included. Server-side-only Fabric mods are normally fine.
- **26.4.1 reuses the 26.4 data.** Diffing the 26.4 and 26.4.1 server jars shows one wire change:
  the serverbound `set_game_rule` packet now sends a game-rule registry id
  (`entries[].gameRule: varint`) instead of a name. The rest of the protocol and all block, item
  and entity data are the same as 26.4.
- **`block.biome.name` is empty.** prismarine-biome keeps the static biome table and does not see
  the biome registry the server sends at login. `block.biome.id` is correct. This is an older
  prismarine-biome issue and was not changed here.
- **Not published to npm.** Everything installs from GitHub branches. These are unmerged
  upstream PRs (minecraft-data #1358, #1359, #1364, #1366; node-minecraft-data #476;
  node-minecraft-protocol #1561; mineflayer #4263; prismarine-chunk #353; prismarine-item #193;
  prismarine-windows #143; prismarine-physics #174) plus the 26.4.1 changes on top. Move back to
  the npm releases once upstream ships 26.4.1.
- **Only the checks listed above were tested.** Not tested: crafting, containers and chests,
  villager trading, combat, riding, the Nether and End, signs, books. The upstream PR authors
  report that chests, signs and inventory clicks work on Paper 26.4.
