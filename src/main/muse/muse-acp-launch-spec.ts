import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import type { AcpInstructionsDelivery } from '../acp/launch/acp-instructions'
import { GENERIC_ACP_DIALECT } from '../acp/acp-dialects/acp-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { writeFolderContextFile } from '../acp/launch/acp-folder-context-file'
import { readEnvironmentVariable } from '../../shared/shell/launch/environment-overlay'
import { ACP_CHAT_COMMAND_IGNORING_TERMINAL } from '../../shared/agent-launch/catalog/acp-chat-command-display'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'

function museInstallDirectories(input: {
  env: Readonly<Record<string, string>>
  homePath: string
}): string[] {
  const { env, homePath } = input
  if (process.platform === 'win32') {
    const localAppData =
      readEnvironmentVariable(env, 'LOCALAPPDATA')?.trim() || join(homePath, 'AppData', 'Local')
    return [join(localAppData, 'Programs', 'muse'), join(homePath, '.local', 'bin')]
  }
  return [join(homePath, '.local', 'bin'), '/usr/local/bin']
}

const deliverMuseInstructions: AcpInstructionsDelivery = {
  eachStart: true,
  launch: async ({ text, cwd }) => {
    await writeFolderContextFile(cwd, 'AGENTS.md', 'Muse', text)
    return {}
  }
}

// Meta's Muse Code exposes ACP v1 behind `muse acp` with MUSE_EXPERIMENTAL_ACP=on.
export const MUSE_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'muse',
  command: ACP_CHAT_COMMAND_IGNORING_TERMINAL.muse.command,
  ignoreAgentCommandSetting: true,
  args: () => [...ACP_CHAT_COMMAND_IGNORING_TERMINAL.muse.args],
  env: { MUSE_EXPERIMENTAL_ACP: 'on', MUSE_NO_AUTO_UPDATE: '1' },
  dialect: GENERIC_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('muse')?.loginCommand ?? [],
  account: directoryAccountBinding('XDG_CONFIG_HOME', (homePath) => join(homePath, '.config')),
  installDirectories: museInstallDirectories,
  modelDiscovery: {
    kind: 'session',
    listingNamesConfiguredModel: true,
    inPrivateFolder: true,
    listsOnDemand: true
  },
  instructions: deliverMuseInstructions,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: [],
    resumeAgents: ['muse'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: () => null
  },
  // Muse ACP advertises list and resume but no session/delete.
  keepsEverySession: true
}
