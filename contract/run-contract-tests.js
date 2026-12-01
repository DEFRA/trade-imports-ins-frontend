import { spawn } from 'node:child_process'
import readline from 'node:readline/promises'
import { Writable } from 'node:stream'

const cdpdevSettings = [
  { env: 'IDM_CLIENT_ID', label: 'IDM client ID' },
  { env: 'IDM_CLIENT_SECRET', label: 'IDM client secret' },
  { env: 'IDM_SERVICE_ID', label: 'IDM service ID' },
  {
    env: 'IDM_ORGANISATION_GOVERNMENT_GATEWAY_USER_ID',
    label: 'Organisation user: Government Gateway user ID'
  },
  {
    env: 'IDM_ORGANISATION_GOVERNMENT_GATEWAY_PASSWORD',
    label: 'Organisation user: Government Gateway password'
  },
  {
    env: 'IDM_CITIZEN_GOVERNMENT_GATEWAY_USER_ID',
    label: 'Citizen: Government Gateway user ID'
  },
  {
    env: 'IDM_CITIZEN_GOVERNMENT_GATEWAY_PASSWORD',
    label: 'Citizen: Government Gateway password'
  }
]

const askHidden = async (labels) => {
  let echoTyping = true
  const prompt = readline.createInterface({
    input: process.stdin,
    output: new Writable({
      write(chunk, encoding, done) {
        if (echoTyping) {
          process.stdout.write(chunk)
        }
        done()
      }
    }),
    terminal: true
  })
  const answers = []
  for (const label of labels) {
    process.stdout.write(`${label}: `)
    echoTyping = false
    answers.push((await prompt.question('')).trim())
    echoTyping = true
    process.stdout.write('\n')
  }
  prompt.close()
  return answers
}

const askForMissingCdpdevSettings = async () => {
  const missing = cdpdevSettings.filter(({ env }) => !process.env[env])
  if (missing.length === 0) {
    return {}
  }
  if (!process.stdin.isTTY) {
    throw new Error(
      `IDM_UNDER_TEST=cdpdev needs ${missing.map(({ env }) => env).join(', ')}`
    )
  }
  const answers = await askHidden(missing.map(({ label }) => label))
  return Object.fromEntries(
    missing.map(({ env }, index) => [env, answers[index]])
  )
}

const askedSettings =
  process.env.IDM_UNDER_TEST === 'cdpdev'
    ? await askForMissingCdpdevSettings()
    : {}

const vitest = spawn(
  'npx',
  [
    'vitest',
    'run',
    '--config',
    'vitest.contract.config.js',
    ...process.argv.slice(2)
  ],
  { stdio: 'inherit', env: { ...process.env, ...askedSettings } }
)
vitest.on('exit', (code) => {
  process.exitCode = code ?? 1
})
