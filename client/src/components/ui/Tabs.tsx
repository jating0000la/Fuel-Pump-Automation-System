import { useState, useEffect, useId, type ReactNode } from 'react';

export interface TabItem {
  id: string;
  label: string;
  badge?: string | number;
}

interface TabsProps {
  tabs: TabItem[];
  defaultTab?: string;
  activeTab?:string;
  onTabChange?:(section:string)=>void;
  children: (activeTab: string) => ReactNode;
}

export default function Tabs({ tabs, defaultTab, activeTab, onTabChange, children }: TabsProps) {
  const id=useId();
  const [internal, setInternal] = useState(defaultTab ?? tabs[0]?.id ?? '');

  const active=activeTab ?? internal;
  function setActive(section:string){setInternal(section);onTabChange?.(section);}
  useEffect(() => {
    if (!tabs.find((t) => t.id === active)) {
      setActive(tabs[0]?.id ?? '');
    }
  }, [tabs, active]);

  return (
    <div>
      <div className="tab-bar" role="tablist" aria-label="Page sections">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button" role="tab" id={`${id}-${tab.id}`} aria-selected={active===tab.id} aria-controls={`${id}-panel`} tabIndex={active===tab.id?0:-1}
            onKeyDown={event=>{
              const index=tabs.findIndex(item=>item.id===active);
              const next=event.key==='ArrowRight'?(index+1)%tabs.length:event.key==='ArrowLeft'?(index+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;
              if(next<0)return;event.preventDefault();setActive(tabs[next].id);
              event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
            }}
            className={`tab ${active === tab.id ? 'tab-active' : ''}`}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
            {tab.badge !== undefined && tab.badge !== '' && tab.badge !== 0 && (
              <span className="tab-badge">{tab.badge}</span>
            )}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-6" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${active}`}>
        {children(active)}
      </div>
    </div>
  );
}
