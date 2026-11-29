import type { ReactNode } from 'react';
import Card, { CardHeader } from './Card';
import ValidatedForm from './ValidatedForm';
export default function EntryForm({title,children,onSubmit,error}:{title:string;children:ReactNode;size?:string;onSubmit:()=>void;error?:Error|null}) {
  return <Card><CardHeader title={title}/><ValidatedForm onSubmit={onSubmit} error={error}>{children}</ValidatedForm></Card>;
}
