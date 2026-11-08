// Builds index.html from src/index.template.html and inlines src/vault.mjs.
// No timetable data is embedded: the page loads the encrypted vault.json after sign-in.
import fs from 'fs';
const tpl = fs.readFileSync('src/index.template.html', 'utf8');
const vault = fs.readFileSync('src/vault.mjs', 'utf8').replace(/^export default Vault;\s*$/m, '');
if (!tpl.includes('/*__VAULT__*/')) throw new Error('Template is missing the /*__VAULT__*/ placeholder');
fs.writeFileSync('index.html', tpl.replace('/*__VAULT__*/', () => vault));
console.log('index.html built');
