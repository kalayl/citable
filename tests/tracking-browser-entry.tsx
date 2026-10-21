import React from 'react';import {createRoot} from 'react-dom/client';import {SessionProvider,useSession} from 'next-auth/react';import OwnedTracking from '../components/OwnedTracking';
function Controls(){const {update}=useSession(),[domain,setDomain]=React.useState('regeno.farm');return <><button onClick={()=>{fetch('/test/account?owner=b',{method:'POST'}).then(()=>update());}}>Switch test account</button><button onClick={()=>setDomain(d=>d==='regeno.farm'?'llmscore.io':'regeno.farm')}>Switch test domain</button><OwnedTracking domain={domain}/></>;}
function Root(){return <SessionProvider session={{user:{email:'a@example.com'},expires:'2099-01-01'}}><Controls/></SessionProvider>;}
createRoot(document.getElementById('root')!).render(<Root/>);
