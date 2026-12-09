import {existsSync} from 'node:fs';

// A source-only checkout need not contain the optional local training checkpoint.
export function defaultModelURL(){
  const local=new URL('./trained-state-attention.json',import.meta.url);
  return existsSync(local)?local:new URL('./trained-model.json',import.meta.url);
}
