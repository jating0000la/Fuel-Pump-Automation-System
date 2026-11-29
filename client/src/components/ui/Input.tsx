import { useId, type InputHTMLAttributes } from 'react';
import { useFieldValidation } from './ValidatedForm';
interface InputProps extends InputHTMLAttributes<HTMLInputElement> { label?:string; error?:string; hint?:string; }
export default function Input({label,error,hint,className='',id,required,onBlur,onChange,...props}:InputProps) {
  const generatedId=useId(); const inputId=id || props.name || generatedId; const validation=useFieldValidation();
  const message=error || validation.errors[inputId];
  return <div>
    {label && <label htmlFor={inputId} className="label">{label}</label>}
    <input {...props} data-example={hint || props.placeholder} id={inputId} required={required ?? label?.includes('*')} aria-invalid={Boolean(message)} aria-describedby={message ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined}
      className={`input ${message ? 'border-red-500 ring-1 ring-red-300' : ''} ${className}`}
      onBlur={event=>{validation.check(event.currentTarget);onBlur?.(event);}} onChange={event=>{onChange?.(event);if(message) validation.check(event.currentTarget);}} />
    {hint && <p id={`${inputId}-hint`} className="mt-1 text-xs text-ink-500">{hint}</p>}
    {message && <p id={`${inputId}-error`} role="alert" className="mt-1 text-sm text-red-700">{message}</p>}
  </div>;
}
