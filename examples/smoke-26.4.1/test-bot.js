// End-to-end check for mineflayer on a local vanilla 26.4.1 server.
// Usage: node test-bot.js [host] [port] [minutes]
const mineflayer = require('mineflayer')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const { Vec3 } = require('vec3')
const rcon = require('./rcon') // local test server only: RCON 127.0.0.1:25598, password localtest

const host = process.argv[2] || '127.0.0.1'
const port = Number(process.argv[3] || 25599)
const stayMinutes = Number(process.argv[4] || 5.5)
if (host === '10.244.210.208') throw new Error('refusing to connect to the owner\'s real server')

const t0 = Date.now()
const ts = () => `[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s]`
const log = (...a) => console.log(ts(), ...a)
const results = {}
const pass = (k, msg) => { results[k] = 'PASS'; log(`PASS ${k}: ${msg}`) }
const fail = (k, msg) => { results[k] = 'FAIL'; log(`FAIL ${k}: ${msg}`) }
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))
async function serverTest (cmd, tries = 20) {
  let r
  for (let i = 0; i < tries; i++) { r = await rcon(cmd).catch(e => e.message); if (r === 'Test passed') return r + (i ? ` (after ${i * 250}ms)` : ''); await sleep(250) }
  return r
}
const withTimeout = (p, ms, what) => Promise.race([p, sleep(ms).then(() => { throw new Error(`timeout: ${what}`) })])

const bot = mineflayer.createBot({ host, port, username: 'HermesBot', version: '26.4.1', auth: 'offline', hideErrors: false })
bot.loadPlugin(pathfinder)

let keepAlives = 0
let packets = 0
const packetNames = new Map()
bot._client.on('packet', (data, meta) => {
  packets++
  packetNames.set(meta.name, (packetNames.get(meta.name) || 0) + 1)
  if (meta.name === 'keep_alive') {
    keepAlives++
    log(`keep_alive #${keepAlives} id=${data.keepAliveId}`)
  }
})
bot._client.on('error', e => log('CLIENT ERROR', e && e.stack ? e.stack : e))
bot.on('error', e => log('BOT ERROR', e && e.stack ? e.stack : e))
bot.on('kicked', (reason, loggedIn) => log('KICKED', loggedIn, JSON.stringify(reason)))
bot.on('end', reason => { log('END', reason); summary(); process.exit(0) })
bot.on('login', () => pass('login', `logged in as ${bot.username}, protocol ${bot.protocolVersion}, version ${bot.version}, entity ${bot.entity && bot.entity.id}`))
bot.on('messagestr', (msg, pos) => log(`message[${pos}]: ${msg}`))

function summary () {
  log('packets received', packets, 'distinct', packetNames.size, 'keep_alive', keepAlives)
  log('RESULTS', JSON.stringify(results))
}

function inventoryCount (name) {
  return bot.inventory.items().filter(i => i.name === name).reduce((a, i) => a + i.count, 0)
}

bot.once('spawn', async () => {
  try {
    await rcon('execute in minecraft:overworld positioned 256 0 192 positioned over motion_blocking_no_leaves run tp HermesBot ~ ~ ~').then(r => log('rcon tp:', r))
    await sleep(3000)
    pass('spawn', `pos=${bot.entity.position} dim=${bot.game.dimension} gamemode=${bot.game.gameMode} health=${bot.health}`)
    await bot.waitForChunksToLoad()
    log('chunks loaded', Object.keys(bot.world.async.columns || {}).length || '(n/a)')
    const below = bot.blockAt(bot.entity.position.offset(0, -1, 0))
    log('block below', below && below.name, below && below.position)

    // chat
    const echo = new Promise(resolve => bot.on('chat', (u, m) => { if (u === 'HermesBot' && m.includes('hello from 26.4.1')) resolve() }))
    bot.chat('hello from 26.4.1')
    try { await withTimeout(echo, 10000, 'chat echo'); pass('chat', 'own chat message echoed back by the server') } catch (e) { fail('chat', e.message) }

    // pathfinder walk
    const mv = new Movements(bot)
    mv.canDig = false
    mv.allow1by1towers = false
    mv.scafoldingBlocks = [] // keep the dug block for the place check
    bot.pathfinder.thinkTimeout = 20000
    bot.pathfinder.setMovements(mv)
    const start = bot.entity.position.clone()
    const grass = bot.registry.blocksByName.grass_block.id
    const dry = bot.findBlocks({ matching: grass, maxDistance: 24, count: 2000 })
      .filter(p => p.distanceTo(start) >= 10 && p.distanceTo(start) <= 20 &&
        bot.blockAt(p.offset(0, 1, 0))?.name !== 'water' && bot.blockAt(p.offset(0, 2, 0))?.name === 'air' &&
        [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => bot.blockAt(p.offset(dx, 0, dz))?.name === 'grass_block'))
    if (!dry.length) throw new Error('no dry target found')
    const target = dry[0].offset(0, 1, 0)
    log('walking to', target)
    try {
      await withTimeout(bot.pathfinder.goto(new goals.GoalNear(target.x, target.y, target.z, 1.5)), 90000, 'pathfinder goto')
      const d = bot.entity.position.distanceTo(start)
      pass('pathfinder', `reached ${bot.entity.position.floored()} (moved ${d.toFixed(1)} blocks, target ${target})`)
    } catch (e) {
      fail('pathfinder', `${e.message}; now at ${bot.entity.position.floored()}`)
    }
    log('server sees', await rcon('data get entity HermesBot Pos').catch(e => e.message))

    // dig a block next to the feet
    const names = ['dirt', 'grass_block', 'sand', 'gravel', 'stone', 'coarse_dirt', 'podzol', 'snow_block', 'moss_block', 'mud', 'clay']
    const ids = names.map(n => bot.registry.blocksByName[n]?.id).filter(x => x !== undefined)
    const diggable = bot.findBlocks({ matching: ids, maxDistance: 4, count: 50 })
      .map(p => bot.blockAt(p))
      .filter(b => bot.blockAt(b.position.offset(0, 1, 0))?.name === 'air' && bot.canDigBlock(b))
      .sort((x, y) => x.position.distanceTo(bot.entity.position) - y.position.distanceTo(bot.entity.position))[0]
    if (!diggable) throw new Error('no diggable block nearby')
    const digPos = diggable.position.clone()
    const dropItem = diggable.name === 'grass_block' ? 'dirt' : (diggable.name === 'stone' ? 'cobblestone' : diggable.name)
    const before = inventoryCount(dropItem)
    log(`digging ${diggable.name} at ${digPos}, expected drop ${dropItem}, have ${before}`)
    const slotUpdates = []
    const onSlot = (slot, oldItem, newItem) => slotUpdates.push(`${slot}:${oldItem ? oldItem.name + 'x' + oldItem.count : 'empty'}->${newItem ? newItem.name + 'x' + newItem.count : 'empty'}`)
    bot.inventory.on('updateSlot', onSlot)
    const collected = new Promise(resolve => bot.on('playerCollect', (collector, item) => { if (collector === bot.entity) resolve(item) }))
    try {
      await withTimeout(bot.dig(diggable, true), 30000, 'dig')
      const after = bot.blockAt(digPos)
      if (after.name === 'air') pass('dig', `${diggable.name} at ${digPos} is now ${after.name}; server: ${await serverTest(`execute if block ${digPos.x} ${digPos.y} ${digPos.z} minecraft:air`)}`)
      else fail('dig', `block is still ${after.name}`)
    } catch (e) { fail('dig', e.message) }

    // pick up the drop: walk onto the dug position
    try {
      bot.pathfinder.setGoal(new goals.GoalBlock(digPos.x, digPos.y, digPos.z))
      const item = await withTimeout(collected, 20000, 'playerCollect')
      bot.pathfinder.setGoal(null)
      await sleep(500)
      pass('pickup', `playerCollect fired for entity ${item && item.id} (${item && item.name})`)
    } catch (e) { bot.pathfinder.setGoal(null); fail('pickup', e.message) }
    await sleep(1000)
    const afterCount = inventoryCount(dropItem)
    log('slot updates:', slotUpdates.join(', ') || '(none)')
    if (afterCount > before) pass('inventory', `${dropItem} count ${before} -> ${afterCount}; server: ${await rcon('clear HermesBot minecraft:' + dropItem + ' 0').catch(e => e.message)}`)
    else fail('inventory', `${dropItem} count ${before} -> ${afterCount}`)

    // place the block back
    try {
      const item = bot.inventory.items().find(i => i.name === dropItem)
      if (!item) throw new Error('nothing to place')
      await bot.equip(item, 'hand')
      bot.pathfinder.setGoal(new goals.GoalNear(digPos.x + 2, digPos.y, digPos.z, 1))
      await sleep(3000)
      bot.pathfinder.setGoal(null)
      log('before place: held', bot.heldItem && bot.heldItem.name, 'items', bot.inventory.items().map(i => i.name + 'x' + i.count).join(','), 'bot at', bot.entity.position.floored(), 'server', await rcon('data get entity HermesBot Pos').catch(e => e.message))
      const ref = bot.blockAt(digPos.offset(0, -1, 0))
      log(`placing ${item.name} on ${ref.name} at ${ref.position}`)
      await withTimeout(bot.placeBlock(ref, new Vec3(0, 1, 0)), 15000, 'placeBlock')
      const placed = bot.blockAt(digPos)
      const srv = await serverTest(`execute if block ${digPos.x} ${digPos.y} ${digPos.z} minecraft:${dropItem}`)
      if (placed.name === dropItem) pass('place', `${placed.name} at ${digPos}; inventory now ${inventoryCount(dropItem)}; server: ${srv}`)
      else fail('place', `block is ${placed.name}; server: ${srv}`)
    } catch (e) { fail('place', e.message) }

    // stay connected
    const until = t0 + stayMinutes * 60000
    log(`staying connected until ${stayMinutes} min after start`)
    while (Date.now() < until) {
      await sleep(30000)
      log(`alive: health=${bot.health} food=${bot.food} pos=${bot.entity.position.floored()} below=${bot.blockAt(bot.entity.position.offset(0, -0.5, 0))?.name} keep_alive=${keepAlives} packets=${packets}; server ${await rcon('data get entity HermesBot Pos').catch(e => e.message)}`)
    }
    const mins = (Date.now() - t0) / 60000
    if (keepAlives > 0) pass('keepalive', `connected ${mins.toFixed(2)} min, answered ${keepAlives} keep_alive packets`)
    else fail('keepalive', 'no keep_alive seen')
    bot.chat('test finished')
    await sleep(1000)
    summary()
    bot.quit('done')
  } catch (e) {
    log('TEST ERROR', e.stack)
    summary()
    bot.quit('error')
  }
})
