import {z} from 'zod';
import {ApiError} from './tenant';
const cursor=z.object({time:z.string().datetime({offset:true}),id:z.string().regex(/^(?:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}(?::completed)?|operator:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}:failed)$/)}).strict();
export function decodeCursor(value:string|null){if(!value)return null;try{if(value.length>512||! /^[A-Za-z0-9_-]+$/.test(value))throw Error();return cursor.parse(JSON.parse(Buffer.from(value,'base64url').toString()));}catch{throw new ApiError(400,'Invalid cursor');}}
export function encodeCursor(time:unknown,id:unknown){return Buffer.from(JSON.stringify({time:new Date(String(time)).toISOString(),id})).toString('base64url');}
