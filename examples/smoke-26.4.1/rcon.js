// Minimal RCON client for the local test server (127.0.0.1 only).
const net = require('net')

function rcon (command, { host = '127.0.0.1', port = 25598, password = 'localtest' } = {}) {
  return new Promise((resolve, reject) => {
    const sock = net.connect(port, host)
    let buf = Buffer.alloc(0)
    let authed = false
    const send = (id, type, body) => {
      const b = Buffer.from(body, 'utf8')
      const p = Buffer.alloc(14 + b.length)
      p.writeInt32LE(10 + b.length, 0)
      p.writeInt32LE(id, 4)
      p.writeInt32LE(type, 8)
      b.copy(p, 12)
      sock.write(p)
    }
    sock.on('connect', () => send(1, 3, password))
    sock.on('data', d => {
      buf = Buffer.concat([buf, d])
      while (buf.length >= 4) {
        const len = buf.readInt32LE(0)
        if (buf.length < len + 4) break
        const id = buf.readInt32LE(4)
        const body = buf.slice(12, 4 + len - 2).toString('utf8')
        buf = buf.slice(4 + len)
        if (!authed) {
          if (id === -1) return reject(new Error('rcon auth failed'))
          authed = true
          send(2, 2, command)
        } else {
          sock.end()
          resolve(body)
        }
      }
    })
    sock.on('error', reject)
    setTimeout(() => { sock.destroy(); reject(new Error('rcon timeout')) }, 10000)
  })
}

module.exports = rcon
if (require.main === module) rcon(process.argv.slice(2).join(' ')).then(console.log, e => { console.error(e.message); process.exit(1) })
