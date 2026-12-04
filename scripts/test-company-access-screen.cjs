const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

const clientApi = read('web/src/lib/client-api.ts')
const companySwitcher = read('web/src/components/company-switcher.tsx')
const companyWorkspace = read('web/src/components/company-workspace.tsx')

assert.match(clientApi, /companyWorkspaceRedirectPending/)
assert.match(clientApi, /onCompanyWorkspace \|\| companyWorkspaceRedirectPending/)
assert.match(clientApi, /window\.location\.replace\("\/settings\?tab=companies"\)/)
assert.doesNotMatch(clientApi, /window\.location\.assign\("\/organization"\)/)
assert.match(companySwitcher, /if \(!selection\) return undefined/)
assert.match(companyWorkspace, /No company assigned/)
assert.match(companyWorkspace, /Please see an administrator to assign your account to a company\./)

console.log('Company access screen checks passed.')
