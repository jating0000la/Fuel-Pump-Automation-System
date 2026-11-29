export const DRAFT_PREFIX='pump:draft:v1:';
export const DRAFT_EVENT='pump-drafts-updated';
export const DRAFT_STORAGE_ERROR='pump-drafts-storage-error';
export interface DraftRecord<T=unknown> {
  version:1; key:string; userId:number; name:string; label:string; page:string; scope:string; savedAt:string; value:T;
}
export function draftKey(userId:number,name:string,scope:string):string {return `${DRAFT_PREFIX}${userId}:${scope}:${name}`;}
export function parseDraft<T>(raw:string|null,key:string,userId:number):DraftRecord<T>|null {
  try {const record=JSON.parse(raw ?? 'null');return record?.version===1&&record.key===key&&record.userId===userId&&typeof record.name==='string'&&typeof record.label==='string'&&typeof record.scope==='string'&&typeof record.savedAt==='string'&&!Number.isNaN(Date.parse(record.savedAt))&&key===draftKey(userId,record.name,record.scope)&&typeof record.page==='string'&&record.page.startsWith('/')&&!record.page.startsWith('//')&&'value' in record ? record : null;}catch{return null;}
}
export function readDrafts(userId:number):DraftRecord[] {
  try{return Object.keys(localStorage).filter(key=>key.startsWith(`${DRAFT_PREFIX}${userId}:`)).flatMap(key=>{
    const record=parseDraft(localStorage.getItem(key),key,userId);return record?[record]:[];
  }).sort((a,b)=>b.savedAt.localeCompare(a.savedAt));}catch{return [];}
}
export function notifyDrafts(){window.dispatchEvent(new Event(DRAFT_EVENT));}
export function removeDraft(key:string){try{localStorage.removeItem(key);notifyDrafts();}catch{/* Optional local storage. */}}
