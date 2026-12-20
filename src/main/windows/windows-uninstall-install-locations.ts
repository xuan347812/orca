import { execFileSync } from 'node:child_process'
import { dirname, isAbsolute } from 'node:path'
import { windowsSystem32Binary } from '@orca/process-host/windows-system-binary'

const UNINSTALL_ROOTS = [
  'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall',
  'HKLM\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'
] as const

const cachedInstallDirs = new Map<string, string[]>()

function stripWindowsCommand(value: string): string {
  const trimmed = value.trim()
  if (trimmed.startsWith('"')) {
    const end = trimmed.indexOf('"', 1)
    if (end > 1) {
      return trimmed.slice(1, end)
    }
  }
  const iconWithoutIndex = trimmed.replace(/,\s*-?\d+\s*$/, '')
  return iconWithoutIndex.trim()
}

function windowsAbsoluteDir(value: string, isFilePath: boolean): string | null {
  const clean = stripWindowsCommand(value)
  if (!clean || (!/^[A-Za-z]:[\\/]/.test(clean) && !clean.startsWith('\\\\'))) {
    return null
  }
  const dir = isFilePath ? dirname(clean) : clean.replace(/[\\/]+$/, '')
  return dir && isAbsolute(dir) ? dir : null
}

function parseRegBlocks(stdout: string, displayName: string): string[] {
  const dirs = new Set<string>()
  const wanted = displayName.toLowerCase()
  const blocks = stdout.split(/^(?=HKEY_)/m).filter((block) => /^HKEY_/i.test(block))
  for (const block of blocks) {
    const values = new Map<string, string>()
    let matched = false
    for (const line of block.split(/\r?\n/)) {
      const match = /^\s+(\S+)\s+REG_[A-Z0-9_]+\s+(.*)$/.exec(line)
      if (!match) {
        continue
      }
      const [, name, value] = match
      values.set(name.toLowerCase(), value.trim())
      if (name.toLowerCase() === 'displayname' && value.toLowerCase().includes(wanted)) {
        matched = true
      }
    }
    if (!matched) {
      continue
    }
    for (const key of ['installlocation', 'displayicon', 'uninstallstring']) {
      const value = values.get(key)
      if (!value) {
        continue
      }
      const dir = windowsAbsoluteDir(value, key !== 'installlocation')
      if (dir) {
        dirs.add(dir)
      }
    }
  }
  return [...dirs]
}

/** Install roots recorded by Windows' per-user and machine uninstall entries for `displayName`. */
export function windowsUninstallInstallLocations(
  displayName: string,
  platform: NodeJS.Platform = process.platform
): string[] {
  if (platform !== 'win32') {
    return []
  }
  const cached = cachedInstallDirs.get(displayName)
  if (cached) {
    return cached
  }
  const regExe = windowsSystem32Binary('reg.exe')
  const found = new Set<string>()
  for (const root of UNINSTALL_ROOTS) {
    let stdout = ''
    try {
      stdout = execFileSync(
        regExe,
        ['query', root, '/s', '/f', displayName, '/d'],
        { encoding: 'utf8', timeout: 3000, windowsHide: true }
      )
    } catch (error) {
      // reg.exe exits non-zero when the search finds no matches.
      const captured = (error as { stdout?: unknown }).stdout
      stdout = typeof captured === 'string' ? captured : ''
    }
    for (const dir of parseRegBlocks(stdout, displayName)) {
      found.add(dir)
    }
  }
  const result = [...found]
  cachedInstallDirs.set(displayName, result)
  return result
}
