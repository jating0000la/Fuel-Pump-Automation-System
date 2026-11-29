import { useEffect, useId, useRef, type ReactNode } from 'react';
interface ModalProps {open:boolean;title:string;onClose:()=>void;children:ReactNode;size?:'sm'|'md'|'lg';}
const sizeClass={sm:'max-w-md',md:'max-w-lg',lg:'max-w-2xl'};
export default function Modal({open,title,onClose,children,size='md'}:ModalProps) {
  const id=useId();const panel=useRef<HTMLDivElement>(null);const close=useRef(onClose);close.current=onClose;
  useEffect(()=>{
    if(!open)return;
    const previous=document.activeElement as HTMLElement|null;
    const focusable=()=>Array.from(panel.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],[tabindex="0"]') ?? []).filter(element=>element.getClientRects().length>0);
    focusable()[0]?.focus();
    const handler=(event:KeyboardEvent)=>{
      if(event.key==='Escape'){event.preventDefault();event.stopPropagation();close.current();}
      if(event.key==='Tab'){
        const controls=focusable();const first=controls[0];const last=controls[controls.length-1];
        if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}
        else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}
      }
    };
    document.addEventListener('keydown',handler);
    return()=>{document.removeEventListener('keydown',handler);if(previous?.isConnected)previous.focus();};
  },[open]);
  if(!open)return null;
  return <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
    <div className="absolute inset-0 bg-ink-950/50 backdrop-blur-sm" onClick={onClose}/>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={id} className={`relative w-full ${sizeClass[size]} bg-white rounded-2xl shadow-xl border border-ink-200`}>
      <div className="flex items-center justify-between px-6 py-4 border-b border-ink-200"><h2 id={id} className="text-lg font-semibold text-ink-900">{title}</h2><button type="button" aria-label="Close dialog" onClick={onClose} className="p-2 text-ink-500 hover:text-ink-800">✕</button></div>
      <div className="px-6 py-5 max-h-[75vh] overflow-y-auto">{children}</div>
    </div>
  </div>;
}
