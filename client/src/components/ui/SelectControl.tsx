import { useId, type SelectHTMLAttributes } from 'react';
import { useFieldValidation } from './ValidatedForm';
export default function SelectControl({label,required,id,className='',onChange,onBlur,children,...props}:SelectHTMLAttributes<HTMLSelectElement>&{label:string}) {
  const generated=useId(); const fieldId=id || generated; const validation=useFieldValidation(); const message=validation.errors[fieldId];
  return <div><label className="label" htmlFor={fieldId}>{label}</label><select {...props} id={fieldId} required={required ?? label.includes('*')} className={`input ${message?'border-red-500 ring-1 ring-red-300':''} ${className}`} aria-invalid={Boolean(message)} aria-describedby={message?`${fieldId}-error`:undefined}
    onChange={event=>{onChange?.(event);if(message) validation.check(event.currentTarget);}} onBlur={event=>{validation.check(event.currentTarget);onBlur?.(event);}}>{children}</select>
    {message && <p id={`${fieldId}-error`} role="alert" className="text-sm text-red-700 mt-1">{message}</p>}
  </div>;
}
