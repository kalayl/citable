import {createPool,type VercelPool} from '@vercel/postgres';
import {neonConfig} from '../node_modules/@vercel/postgres/node_modules/@neondatabase/serverless/index.mjs';
/** Native serverless transport with a dedicated least-privileged app credential.
 * Does not rewrite POSTGRES_URL/DATABASE_URL or touch provider config. All app
 * storage and the SQL-tag rate limiter must use this same explicit pool.
 */
export function appDatabaseUrl(env:NodeJS.ProcessEnv=process.env){
 const scoped=env.CITABLE_APP_DATABASE_URL;
 if(env.CITABLE_REQUIRE_SCOPED_DB==='1'&&!scoped)throw new Error('Scoped application database credential unavailable');
 const value=scoped||env.POSTGRES_URL||env.DATABASE_URL;
 if(scoped){const u=new URL(scoped);if(!['postgres:','postgresql:'].includes(u.protocol)||!/^citable_tracking_app_[a-z0-9_]+$/.test(decodeURIComponent(u.username))||!u.password||!u.hostname||!/^(require|verify-full)$/.test(u.searchParams.get('sslmode')||''))throw new Error('Invalid scoped app database credential');}
 return value;
}
let pool:VercelPool|undefined;
export function getAppPool(){const connectionString=appDatabaseUrl();if(!connectionString)return null;
 // Opt-in isolated native serialization test only. Production cannot activate.
 if(process.env.NODE_ENV!=='production'&&process.env.CITABLE_LOCAL_NATIVE_TEST==='1'){const u=new URL(connectionString);if(u.hostname!=='localhost'||!/^\/citable_activation18_restore_(production|staging)$/.test(u.pathname))throw Error('Isolated native test target required');neonConfig.poolQueryViaFetch=true;neonConfig.fetchEndpoint='http://127.0.0.1:3199/sql';}
 return pool||=createPool({connectionString});}
export const appSql:VercelPool['sql']=(strings,...values)=>{const p=getAppPool();if(!p)throw new Error('Application database unavailable');return p.sql(strings,...values);};
