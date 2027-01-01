/** Cyber Arsenal as a tab of the golden home. It has its own black screen over everything else and stays alive behind it. */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArsenalConsole } from '../arsenal/console';
import { send } from './useHub';

export function ArsenalWork({ shown, onSay, onBusy, onBack }: { shown: boolean; onSay(text: string): void; onBusy(busy: boolean): void; onBack(): void }) {
  const box = useRef<HTMLDivElement>(null), view = useRef<ArsenalConsole | null>(null), calls = useRef({ onSay, onBusy, onBack }); calls.current = { onSay, onBusy, onBack };
  useEffect(() => { const v = new ArsenalConsole(box.current!, (path, body) => send(path, body), { back: () => calls.current.onBack(), say: t => calls.current.onSay(t), busy: b => calls.current.onBusy(b) }); view.current = v; return () => v.close(); }, []);
  useEffect(() => { view.current?.show(shown); }, [shown]);
  return createPortal(<div ref={box} hidden={!shown} data-arsenal="" />, document.getElementById('myraa-holographic-desktop') ?? document.body);
}
