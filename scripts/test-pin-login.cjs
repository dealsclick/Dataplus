const assert = require('node:assert/strict')
const fs = require('node:fs')

const server = fs.readFileSync('server.js', 'utf8')
const app = fs.readFileSync('web/src/App.tsx', 'utf8')

const login = server.slice(server.indexOf('if (req.method === "POST" && url.pathname === "/api/auth/login")'), server.indexOf('if (req.method === "POST" && url.pathname === "/api/auth/logout")'))
assert.match(login, /credentialType === "pin"[\s\S]*verifyWarehousePin\(user, credential\)/)
assert.doesNotMatch(login, /warehousePinAllowed|body\.warehouseLogin === true/, 'PIN login must work from the main desktop login')
assert.match(login, /12 \* 60 \* 60 \* 1000/, 'PIN sessions must retain the shorter expiry')

const credentialGate = server.slice(server.indexOf('const ownPasswordMatch ='), server.indexOf('if (url.pathname === "/api/activity"'))
assert.match(credentialGate, /creatingOwnPin[\s\S]*changingOwnCredentials/)
assert.match(credentialGate, /!changingOwnCredentials && !userCan/)

const pinHandler = server.slice(server.indexOf('const warehouseCredentialsMatch ='), server.indexOf('const resetPasswordMatch ='))
assert.match(pinHandler, /settingOwnPin[\s\S]*warehousePinHash[\s\S]*already configured/)
assert.match(pinHandler, /settingOwnPin \? \{\} : \{ users:/, 'Self-service response must not expose the user directory')

const loginPage = app.slice(app.indexOf('function LoginPage('), app.indexOf('type WarehouseApkStatus'))
assert.match(loginPage, />PIN<\/Button>[\s\S]*>Password<\/Button>/)
assert.doesNotMatch(loginPage, /\{warehouseLogin \? <div/, 'Desktop login must always display PIN and password choices')

assert.match(app, /const \[username, setUsername\] = useState\(""\)/)
assert.match(app, /pinSetupOpen \|\| pinSetupRequired/)
assert.match(app, /showCloseButton=\{!pinSetupRequired\}/)
assert.match(app, /Create your sign-in PIN to continue/)
assert.match(app, /\/warehouse-credentials[\s\S]*Create your sign-in PIN/)
assert.match(app, /warehousePinConfigured: true/)

console.log('Desktop PIN login and persistent self-service PIN setup checks passed.')
