import fs from 'node:fs';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
const out=process.argv[2];if(!out)throw Error('Output directory required');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const tracked=execFileSync('git',['diff','--name-only'],{encoding:'utf8'}).trim().split('\n');
const untracked=execFileSync('git',['ls-files','--others','--exclude-standard'],{encoding:'utf8'}).trim().split('\n').filter(x=>x&&!['.engineering-task.txt','drizzle/migration-receipt.json'].includes(x));
const files=[...new Set([...tracked,...untracked])].sort().map(path=>({path,bytes:fs.statSync(path).size,sha256:hash(fs.readFileSync(path))}));
const manifest={head:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),at:new Date().toISOString(),candidateSha256:hash(JSON.stringify(files)),files,preserved:['.engineering-task.txt','drizzle/migration-receipt.json'].map(path=>({path,sha256:hash(fs.readFileSync(path))})),frozenInitialFiles:['scripts/database-operations.ts','scripts/database-operations-cli.ts','drizzle/reviewed-migrations.json','drizzle/meta/_journal.json'].map(path=>({path,sha256:hash(fs.readFileSync(path))}))};
fs.mkdirSync(out,{recursive:true});fs.writeFileSync(out+'/candidate-manifest.json',JSON.stringify(manifest,null,2)+'\n');fs.writeFileSync(out+'/candidate.diff',execFileSync('git',['diff','--binary']));for(const path of untracked){const dest=out+'/new-files/'+path;fs.mkdirSync(dest.slice(0,dest.lastIndexOf('/')),{recursive:true});fs.copyFileSync(path,dest);}
console.log(JSON.stringify({files:files.length,candidateSha256:manifest.candidateSha256,head:manifest.head}));
