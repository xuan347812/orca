import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import type { AcpInstructionsDelivery } from '../acp/launch/acp-instructions'
import { GENERIC_ACP_DIALECT } from '../acp/acp-dialects/acp-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { writeFolderContextFile } from '../acp/launch/acp-folder-context-file'
import { readEnvironmentVariable } from '../../shared/shell/launch/environment-overlay'
import { ACP_CHAT_COMMAND_IGNORING_TERMINAL } from '../../shared/agent-launch/catalog/acp-chat-command-display'
import { agentSessionSetupFor } from '../../shared/agent-session/lifecycle/launch/agent-session-setup-commands'

function traeInstallDirectories(input: {
  env: Readonly<Record<string, string>>
  homePath: string
}): string[] {
  const { env, homePath } = input
  if (process.platform === 'win32') {
    const localAppData =
      readEnvironmentVariable(env, 'LOCALAPPDATA')?.trim() || join(homePath, 'AppData', 'Local')
    return [join(localAppData, 'Programs', 'TraeCLI', 'bin'), join(homePath, '.trae', 'bin')]
  }
  return [join(homePath, '.local', 'bin'), '/usr/local/bin']
}

const deliverTraeInstructions: AcpInstructionsDelivery = {
  eachStart: true,
  launch: async ({ text, cwd }) => {
    await writeFolderContextFile(cwd, 'AGENTS.md', 'TRAE', text)
    return {}
  }
}

// TRAE CN's CLI (`traecli`) speaks ACP v1 over stdio. Its terminal Command is the bare TUI,
// so chat uses the fixed `acp serve` subcommand instead of the user's terminal arguments.
export const TRAE_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'trae',
  command: ACP_CHAT_COMMAND_IGNORING_TERMINAL.trae.command,
  ignoreAgentCommandSetting: true,
  args: () => [...ACP_CHAT_COMMAND_IGNORING_TERMINAL.trae.args],
  env: { RUST_LOG: 'error' },
  dialect: GENERIC_ACP_DIALECT,
  loginCommand: agentSessionSetupFor('trae')?.loginCommand ?? [],
  account: directoryAccountBinding('TRAE_HOME', (homePath) => join(homePath, '.trae')),
  installDirectories: traeInstallDirectories,
  modelDiscovery: {
    kind: 'session',
    listingNamesConfiguredModel: true,
    inPrivateFolder: true,
    listsOnDemand: true
  },
  instructions: deliverTraeInstructions,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: [],
    resumeAgents: ['trae'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: () => null
  },
  // Its ACP advertises session/close and list, but no session/delete.
  keepsEverySession: true
}
