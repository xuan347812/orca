import { existsSync, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import type { AcpInstructionsDelivery } from '../acp/launch/acp-instructions'
import type { AcpAccountBinding } from '../acp/launch/acp-account-binding'
import { GENERIC_ACP_DIALECT } from '../acp/acp-dialects/acp-dialect'
import { writeFolderContextFile } from '../acp/launch/acp-folder-context-file'
import { windowsUninstallInstallLocations } from '../windows/windows-uninstall-install-locations'
import { readEnvironmentVariable } from '../../shared/shell/launch/environment-overlay'
import { ACP_CHAT_COMMAND_IGNORING_TERMINAL } from '../../shared/agent-launch/catalog/acp-chat-command-display'
import { isLegacyAgentSessionAccountHome } from '../../shared/agent-session/lifecycle/accounts/agent-session-account-home'

const DUMATE_ACCOUNT_VARIABLE = 'DUMATE_CONFIG_HOME'

/**
 * DuMate's desktop app renders the active account's opencode.json under
 * `%APPDATA%\qianfan-desktop-app\qianfan_desk_xdg\<userId>\config\opencode\opencode.json`.
 * That file carries the live qianfan proxy port and provider models; pick the newest one.
 */
function findDuMateConfigRoot(
  env: Readonly<Record<string, string | undefined>>,
  homePath: string
): string {
  const override = env[DUMATE_ACCOUNT_VARIABLE]?.trim()
  if (override) {
    return override
  }
  const appData = env.APPDATA?.trim() || join(homePath, 'AppData', 'Roaming')
  const xdgBase = join(appData, 'qianfan-desktop-app', 'qianfan_desk_xdg')
  let newest: { path: string; mtime: number } | null = null
  try {
    for (const entry of readdirSync(xdgBase, { withFileTypes: true })) {
      if (!entry.isDirectory()) {
        continue
      }
      const configRoot = join(xdgBase, entry.name, 'config')
      const configFile = join(configRoot, 'opencode', 'opencode.json')
      if (!existsSync(configFile)) {
        continue
      }
      const mtime = statSync(configFile).mtimeMs
      if (!newest || mtime > newest.mtime) {
        newest = { path: configRoot, mtime }
      }
    }
  } catch {
    // DuMate has not run yet; opencode gets an empty config and asks for login.
  }
  return newest?.path ?? join(xdgBase, 'current', 'config')
}

const duMateAccountBinding: AcpAccountBinding = {
  pin: { accountHomeVariable: DUMATE_ACCOUNT_VARIABLE },
  resolve: async ({ launchEnv }) => {
    const homePath = launchEnv.USERPROFILE?.trim() || launchEnv.HOME?.trim() || homedir()
    return {
      variable: DUMATE_ACCOUNT_VARIABLE,
      path: findDuMateConfigRoot(launchEnv, homePath)
    }
  },
  environment: (home, env) => {
    if (!isLegacyAgentSessionAccountHome(home) || home.variable !== DUMATE_ACCOUNT_VARIABLE) {
      throw new Error(`sessions of this agent pin ${DUMATE_ACCOUNT_VARIABLE}`)
    }
    return {
      ...env,
      [DUMATE_ACCOUNT_VARIABLE]: home.path,
      // The bundled opencode reads provider settings from DuMate's rendered config root.
      XDG_CONFIG_HOME: home.path
    }
  }
}

function duMateOpencodeDirs(installRoot: string): string[] {
  const normalized = installRoot.toLowerCase()
  if (normalized.endsWith('\\opencode\\bin')) {
    return [installRoot]
  }
  if (normalized.endsWith('\\opencode')) {
    return [join(installRoot, 'bin')]
  }
  if (normalized.endsWith('\\extra-resource')) {
    return [join(installRoot, 'opencode', 'bin')]
  }
  if (normalized.endsWith('\\resources')) {
    return [join(installRoot, 'extra-resource', 'opencode', 'bin')]
  }
  return [join(installRoot, 'resources', 'extra-resource', 'opencode', 'bin')]
}

function duMateInstallDirectories(input: {
  env: Readonly<Record<string, string>>
  homePath: string
}): string[] {
  const { env, homePath } = input
  const dirs: string[] = []
  const explicit = readEnvironmentVariable(env, 'DUMATE_INSTALL_DIR')?.trim()
  if (explicit) {
    dirs.push(...duMateOpencodeDirs(explicit))
  }
  if (process.platform === 'win32') {
    for (const root of windowsUninstallInstallLocations('DuMate')) {
      dirs.push(...duMateOpencodeDirs(root))
    }
    const localAppData =
      readEnvironmentVariable(env, 'LOCALAPPDATA')?.trim() || join(homePath, 'AppData', 'Local')
    const programFiles = readEnvironmentVariable(env, 'ProgramFiles')?.trim() || 'C:\\Program Files'
    dirs.push(
      ...duMateOpencodeDirs(join(localAppData, 'Programs', 'DuMate')),
      ...duMateOpencodeDirs(join(programFiles, 'DuMate'))
    )
  } else if (process.platform === 'darwin') {
    dirs.push(
      ...duMateOpencodeDirs('/Applications/DuMate.app/Contents'),
      ...duMateOpencodeDirs(join(homePath, 'Applications', 'DuMate.app', 'Contents'))
    )
  } else {
    dirs.push(join(homePath, '.local', 'bin'))
  }
  return [...new Set(dirs)]
}

const deliverDuMateInstructions: AcpInstructionsDelivery = {
  eachStart: true,
  launch: async ({ text, cwd }) => {
    await writeFolderContextFile(cwd, 'AGENTS.md', 'DuMate', text)
    return {}
  }
}

// DuMate has no public CLI; its desktop installer bundles an opencode build that serves ACP.
// Its rendered opencode.json points at the running DuMate main server's qianfan proxy.
export const DUMATE_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'dumate',
  command: ACP_CHAT_COMMAND_IGNORING_TERMINAL.dumate.command,
  ignoreAgentCommandSetting: true,
  args: () => [...ACP_CHAT_COMMAND_IGNORING_TERMINAL.dumate.args],
  env: {},
  dialect: GENERIC_ACP_DIALECT,
  loginCommand: [],
  account: duMateAccountBinding,
  installDirectories: duMateInstallDirectories,
  modelDiscovery: {
    kind: 'session',
    listingNamesConfiguredModel: true,
    inPrivateFolder: true,
    listsOnDemand: true
  },
  instructions: deliverDuMateInstructions,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: [],
    resumeAgents: ['dumate'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: () => null
  },
  // The bundled opencode ACP advertises list and resume but no session/delete.
  keepsEverySession: true
}
