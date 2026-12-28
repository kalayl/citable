import { resolve } from 'node:path';
import { backup, hash, inspect, migrate, restoreVerify, targetIdentity, validateTarget, type Target } from './database-operations';
async function main() {
  const [action, directory, restoreOutput] = process.argv.slice(2);
  const kind = process.env.DB_OPS_KIND as Target['kind'];
  const url = process.env.DB_OPS_URL;
  const localDb = process.env.DB_OPS_LOCAL_DB;
  if (action === 'identity') {
    if (localDb) console.log(hash(`local-peer:${localDb}:postgres`));
    else console.log(targetIdentity(url || '').fingerprint);
    return;
  }
  const target: Target = { kind, url, localDb, fingerprint: process.env.DB_OPS_EXPECTED_FINGERPRINT || '' };
  validateTarget(target);
  if (action === 'inspect') console.log(JSON.stringify(inspect(target), null, 2));
  else if (action === 'backup' && directory) console.log(JSON.stringify(await backup(target, resolve(directory))));
  else if (action === 'migrate' && directory) console.log(JSON.stringify(await migrate(target, resolve(directory), process.env.DB_OPS_AUTHORIZATION || '')));
  else if (action === 'restore-verify' && directory && restoreOutput) console.log(JSON.stringify(restoreVerify(target, resolve(directory), resolve(restoreOutput))));
  else throw new Error('Usage: db:ops identity|inspect|backup DIR|migrate DIR|restore-verify BACKUP_DIR RECEIPT_DIR');
}
void main().catch(error => { console.error(error instanceof Error ? error.message : 'Database operation refused'); process.exitCode = 1; });
