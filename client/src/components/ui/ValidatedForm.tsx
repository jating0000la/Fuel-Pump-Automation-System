import { createContext, useContext, useState, type FormEvent, type ReactNode } from 'react';
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
interface ValidationState { errors: Record<string,string>; check: (element: Control) => void; }
const Context=createContext<ValidationState>({errors:{},check:()=>{}});
export const useFieldValidation=()=>useContext(Context);
export function fieldMessage(element: Control): string {
  if (element.required && !element.value.trim()) return 'This field is required.';
  if (element.validity.rangeUnderflow) return `Enter a value of at least ${element.getAttribute('min')}.`;
  if (element.validity.rangeOverflow) return `Maximum available is ${element.getAttribute('max')}.`;
  if (element.validity.patternMismatch) return element.getAttribute('data-example') || 'Enter a valid value.';
  if (element.validity.stepMismatch) return 'Use up to two decimal places.';
  return element.validationMessage;
}
export default function ValidatedForm({children,onSubmit,error,className='space-y-4'}:{children:ReactNode;onSubmit:()=>void;error?:Error|null;className?:string}) {
  const [errors,setErrors]=useState<Record<string,string>>({});
  function check(element:Control) { setErrors(current=>({...current,[element.id]:fieldMessage(element)})); }
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const controls=Array.from(event.currentTarget.elements).filter((element):element is Control=>element instanceof HTMLInputElement || element instanceof HTMLSelectElement || element instanceof HTMLTextAreaElement).filter(element=>!element.disabled);
    const invalid=controls.filter(element=>fieldMessage(element));
    setErrors(Object.fromEntries(invalid.map(element=>[element.id,fieldMessage(element)])));
    if (invalid.length) { invalid[0].focus(); return; }
    onSubmit();
  }
  return <Context.Provider value={{errors,check}}><form className={className} onSubmit={submit} noValidate>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error.message} Your entries are preserved; correct the values and try again.</p>}
    {children}
  </form></Context.Provider>;
}
