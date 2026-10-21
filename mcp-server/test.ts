/** Deterministic SDK discovery/call and real subprocess stdio acceptance, no live quota. */
import {run} from 'node:test';
import {spec} from 'node:test/reporters';
run({files:['tests/developer-core.test.ts'],execArgv:['--import','tsx'],forceExit:false}).on('test:fail',()=>{process.exitCode=1;}).compose(spec).pipe(process.stdout);
