import fs from 'node:fs';
import path from 'node:path';
// No ESLint dependency is installed. This is an explicitly limited static hygiene check,
// not a substitute for ESLint. TypeScript validates code separately.
let count = 0; const errors = [];
function walk(dir) { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|tsx|mjs)$/.test(p)) { const text = fs.readFileSync(p, 'utf8'); count++; if (text.includes('<<<<<<<') || text.includes('>>>>>>>')) errors.push(`${p}: conflict marker`); if (/\beval\s*\(/.test(text)) errors.push(`${p}: eval`); } } }
for (const dir of ['app', 'components', 'lib', 'db', 'mcp-server', 'scripts', 'tests']) walk(dir);
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; } else console.log(`Static hygiene check passed (${count} files). ESLint is not installed; typecheck is a separate gate.`);
