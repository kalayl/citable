import {readiness} from '../lib/readiness';
// Secret-free actual connectivity/schema check. A CLI success is not deployment/provider acceptance.
async function main(){const result=await readiness();console.log(JSON.stringify(result,null,2));
if(result.database!=='reachable'||result.schema!=='present'||!result.releaseSha)process.exitCode=1;}
void main().catch(()=>{console.error('Readiness check unavailable');process.exitCode=1;});
