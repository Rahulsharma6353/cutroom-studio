'use client';
import { useStore } from '../../store/useStore';
import { I } from '../icons';
import { ChatPanel } from './ChatPanel';
import { Inspector } from './Inspector';

/** Right side of the editor: talk to the editor, or change the selected clip by hand. */
export function RightPanel() {
  const tab = useStore((s) => s.rightTab);
  const setTab = useStore((s) => s.setRightTab);
  const picked = useStore((s) => s.selectedClipIds.length);
  return (
    <aside className="side right" aria-label="Editor and clip settings">
      <div className="tabs" role="tablist">
        <button role="tab" className="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}><I.Spark size={14} /> Editor</button>
        <button role="tab" className="tab" aria-selected={tab === 'inspect'} onClick={() => setTab('inspect')}><I.Sliders size={14} /> Clip{picked > 0 && <b className="tnum">{picked}</b>}</button>
      </div>
      {tab === 'chat' ? <ChatPanel /> : <div className="side-scroll" role="tabpanel"><Inspector /></div>}
    </aside>
  );
}
