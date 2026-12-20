import { join } from 'node:path'
import type { AcpLaunchSpec } from '../acp/launch/acp-launch-contract'
import type { AcpInstructionsDelivery } from '../acp/launch/acp-instructions'
import { GENERIC_ACP_DIALECT } from '../acp/acp-dialects/acp-dialect'
import { directoryAccountBinding } from '../acp/launch/acp-account-binding'
import { writeFolderContextFile } from '../acp/launch/acp-folder-context-file'
import { readEnvironmentVariable } from '../../shared/shell/launch/environment-overlay'

function doubaoInstallDirectories(input: {
  env: Readonly<Record<string, string>>
  homePath: string
}): string[] {
  const { env, homePath } = input
  if (process.platform === 'win32') {
    const localAppData =
      readEnvironmentVariable(env, 'LOCALAPPDATA')?.trim() || join(homePath, 'AppData', 'Local')
    return [join(localAppData, 'doubao_cli', 'app', 'current')]
  }
  return [join(homePath, '.local', 'bin')]
}

// Doubao CLI reads the folder's AGENTS.md (checked live on 2.41.1); Orca's block sits beside the user's own text.
const deliverDoubaoInstructions: AcpInstructionsDelivery = {
  eachStart: true,
  launch: async ({ text, cwd }) => {
    await writeFolderContextFile(cwd, 'AGENTS.md', 'Doubao', text)
    return {}
  }
}

// Doubao's ACP server is standard ACP: session/new reports its modes and models as config options.
export const DOUBAO_LAUNCH_SPEC: AcpLaunchSpec = {
  agent: 'doubao',
  command: 'doubao',
  args: () => ['acp', 'serve'],
  env: {},
  dialect: GENERIC_ACP_DIALECT,
  loginCommand: ['doubao', 'login'],
  account: directoryAccountBinding('DOUBAO_CLI_HOME', (homePath) =>
    join(homePath, '.doubao-cli')
  ),
  installDirectories: doubaoInstallDirectories,
  modelDiscovery: {
    kind: 'session',
    listingNamesConfiguredModel: true,
    inPrivateFolder: true,
    listsOnDemand: true,
    // Doubao's ACP session id is a UUID, while `doubao delete` accepts only its numeric CLI session ids.
    // An unprompted listing session leaves no entry in `doubao --list`, so there is nothing to discard.
    discardSession: async () => {}
  },
  instructions: deliverDoubaoInstructions,
  transcriptImport: null,
  sessionHistory: {
    rowAgents: [],
    resumeAgents: ['doubao'],
    rowSessionId: (link) => link.handle.nativeId,
    parseResumeArgs: () => null
  },
  // Its ACP advertises no session/delete, so a naming task's session would land in the user's history.
  keepsEverySession: true
}
