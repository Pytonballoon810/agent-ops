// What differs between Windows and Linux: finding the running `boost ui`, opening a page, and where
// Boost keeps its price table.

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, execFile } from 'node:child_process'

const WINDOWS = process.platform === 'win32'
const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8' })

// `ss -ltnpH` lines end in  users:(("boost",pid=123,fd=7)). Only your own processes show a pid.
export function parseSs(text) {
  const found = []
  for (const line of text.split('\n')) {
    const port = /\s127\.0\.0\.1:(\d+)\s/.exec(line)?.[1]
    const pid = /\("boost",pid=(\d+)/.exec(line)?.[1]
    if (port && pid) found.push({ port, pid })
  }
  return found
}

// Every port a Boost process listens on at 127.0.0.1, with its process id.
export function boostListeners() {
  if (!WINDOWS) return parseSs(run('ss', ['-ltnpH']))
  const pids = new Set(run('tasklist', ['/FO', 'CSV', '/NH', '/FI', 'IMAGENAME eq boost.exe'])
    .split('\n').map(l => l.split('","')[1]).filter(Boolean))
  return run('netstat', ['-ano', '-p', 'tcp']).split('\n')
    .map(l => l.trim().split(/\s+/))
    .filter(c => c[3] === 'LISTENING' && pids.has(c[4]) && c[1].startsWith('127.0.0.1:'))
    .map(c => ({ port: c[1].split(':')[1], pid: c[4] }))
}

export function openPage(url) {
  if (WINDOWS) execFile('rundll32', ['url.dll,FileProtocolHandler', url], () => {})
  else execFile('xdg-open', [url], () => {})
}

// BOOST_DATA_DIR wins. On Linux the folder is the first usual place that has the table.
export function pricesPath() {
  const home = os.homedir(), file = 'litellm-prices.json'
  if (process.env.BOOST_DATA_DIR) return path.join(process.env.BOOST_DATA_DIR, file)
  if (WINDOWS) return path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'boost', file)
  const dirs = [
    path.join(process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'), 'boost'),
    path.join(process.env.XDG_CACHE_HOME || path.join(home, '.cache'), 'boost'),
    path.join(process.env.XDG_STATE_HOME || path.join(home, '.local', 'state'), 'boost'),
    path.join(home, '.boost'),
  ]
  return path.join(dirs.find(d => fs.existsSync(path.join(d, file))) || dirs[0], file)
}
