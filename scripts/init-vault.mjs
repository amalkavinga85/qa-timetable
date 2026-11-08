// Creates vault.json: the encrypted timetable + the first admin account.
// Run once (or to start over). Nothing readable is written: no usernames, passwords or classes.
//
// Usage:
//   node scripts/init-vault.mjs path/to/timetable.json
//   (asks for the admin username and password; or set TT_ADMIN_USER / TT_ADMIN_PASS)
//
// WARNING: this replaces vault.json, so every existing user account is removed.
import fs from 'fs';
import readline from 'readline';
import Vault from '../src/vault.mjs';

function ask(q, hidden = false) {
  return new Promise(res => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = s => { if (s.includes(q)) rl.output.write(s); };
    rl.question(q, a => { rl.close(); if (hidden) process.stdout.write('\n'); res(a); });
  });
}

const file = process.argv[2] || 'timetable.json';
if (!fs.existsSync(file)) { console.error(`Can't find ${file}. Pass the path to a timetable.json export.`); process.exit(1); }
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
if (!Array.isArray(data.sessions)) { console.error(`${file} is not a timetable export.`); process.exit(1); }

const username = (process.env.TT_ADMIN_USER ?? await ask('Admin username: ')).trim();
const password = process.env.TT_ADMIN_PASS ?? await ask('Admin password: ', true);
if (!username || password.length < 8) { console.error('Username required and password must be at least 8 characters.'); process.exit(1); }

const vault = await Vault.create({ data, admin: { username, password } });
fs.writeFileSync('vault.json', JSON.stringify(vault, null, 2) + '\n');
console.log(`vault.json created: ${data.sessions.length} classes encrypted, 1 admin account.`);
