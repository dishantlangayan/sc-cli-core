import {mkdtempSync, rmSync} from 'node:fs'
import {homedir, tmpdir} from 'node:os'
import {join} from 'node:path'

// Loaded by .mocharc.json before any test file. OrgManager and BrokerAuthManager store logins
// under homedir(), and the tests write and delete those files, so point homedir() at a
// throwaway directory to keep the developer's real logins safe.
const testHome = mkdtempSync(join(tmpdir(), 'sc-cli-core-test-'))
process.env.HOME = testHome
process.env.USERPROFILE = testHome // Windows

if (homedir() !== testHome) {
  throw new Error('Could not redirect the home directory; refusing to run tests against real logins.')
}

process.on('exit', () => {
  rmSync(testHome, {force: true, recursive: true})
})
