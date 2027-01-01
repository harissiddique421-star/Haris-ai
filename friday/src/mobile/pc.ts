/** Settings > PC on the phone: connect to FRIDAY on the owner's PC, share the plan, goals and notes, and ask the PC. */
interface PcBridge { pcState?(): string; pcConnect?(code: string): void; pcItem?(json: string): string; pcAsk?(text: string): boolean; pcSendFile?(): void; }
interface Item { id: string; kind: 'plan' | 'goal' | 'note'; text: string; day: string; time: string; done: boolean; days: string[]; at: number }
interface PcState { paired: boolean; pc: string; online: boolean; problem: string; items: Item[]; asks: { id: string; text: string; answer?: string }[] }

export const PC_MENU = '<button data-go="pc"><b>PC</b><small>Connect Friday on your PC or laptop</small></button>';
export const PC_PAGE = `<div class="settings-page" data-page="pc" hidden>
  <div class="card"><b>Connect</b><small>On the PC open Friday, then Phone, and press Connect phone. Type the code from the PC screen here. Both must be on the same Wi-Fi. Nothing goes through the internet.</small>
    <label id="pc-code-row">Code from the PC<input id="pc-code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" placeholder="ABCDE-FGHJK-LMNPQ"></label>
    <div class="row"><button id="pc-connect" type="button" class="primary">Connect</button><button id="pc-leave" type="button" hidden>Disconnect</button></div>
    <p id="pc-note" class="muted" role="status" aria-live="polite"></p></div>
  <div id="pc-more" hidden>
    <div class="card"><b>Ask the PC</b><small>Friday on the PC does it. What needs your permission is asked on the PC.</small>
      <div class="row"><input id="pc-ask" maxlength="1000" autocomplete="off" enterkeyhint="send" aria-label="Ask the PC" placeholder="Open YouTube on the PC"><button id="pc-ask-send" type="button">Send</button></div>
      <div id="pc-answers" class="muted" aria-live="polite"></div></div>
    <div class="card"><b>Send a file to the PC</b><small>It goes to Downloads on the PC, in the Friday folder. In any other app you can also press Share, then Send to my PC.</small>
      <div class="row"><button id="pc-file" type="button" class="primary">Choose a file</button></div></div>
    <div class="card"><b>Today's plan</b><div id="pc-plan"></div>
      <div class="row"><input id="pc-plan-time" type="time" aria-label="Time, if it has one" style="flex:0 0 7.5em"><input id="pc-plan-text" maxlength="500" autocomplete="off" aria-label="Add to today's plan" placeholder="Add to today"><button data-add="plan" type="button">Add</button></div></div>
    <div class="card"><b>Goals</b><small>Tick a goal on each day you did it.</small><div id="pc-goal"></div>
      <div class="row"><input id="pc-goal-text" maxlength="500" autocomplete="off" aria-label="Add a goal" placeholder="Add a goal"><button data-add="goal" type="button">Add</button></div></div>
    <div class="card"><b>Notes</b><div id="pc-note-list"></div>
      <div class="row"><input id="pc-note-text" maxlength="500" autocomplete="off" aria-label="Add a note" placeholder="Add a note"><button data-add="note" type="button">Add</button></div></div>
  </div>
</div>`;

export const dayOf = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** What ticking or unticking an item changes: a plan is done once, a goal is done on a day. */
export function tick(item: Pick<Item, 'id' | 'kind' | 'days'>, on: boolean, day: string) {
  return item.kind === 'goal' ? { id: item.id, days: on ? [...new Set([...item.days, day])].sort() : item.days.filter(d => d !== day) } : { id: item.id, done: on };
}

export function setupPc(bridge: PcBridge | undefined, notice: (text: string) => void) {
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const change = (value: object) => { const bad = bridge?.pcItem?.(JSON.stringify(value)) ?? 'A newer Friday app is needed.'; if (bad) notice(bad); render(); return !bad; };
  const list = (box: HTMLElement, items: Item[], empty: string, ticked: ((i: Item) => boolean) | null) => {
    box.textContent = ''; if (!items.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = empty; box.append(p); }
    for (const item of items) {
      const row = document.createElement('div'); row.className = 'row'; row.style.alignItems = 'center';
      const label = document.createElement('label'); label.className = 'check'; label.style.cssText = 'flex:1;min-width:0;overflow-wrap:anywhere;margin:0';
      if (ticked) { const c = document.createElement('input'); c.type = 'checkbox'; c.checked = ticked(item); c.onchange = () => change(tick(item, c.checked, dayOf())); label.append(c); }
      label.append(` ${item.time ? `${item.time}  ` : ''}${item.text}`);
      const del = document.createElement('button'); del.type = 'button'; del.textContent = 'Delete'; del.setAttribute('aria-label', `Delete ${item.text}`);
      del.onclick = () => { if (confirm(`Delete "${item.text}" on the phone and the PC?`)) change({ id: item.id, gone: true }); };
      row.append(label, del); box.append(row);
    }
  };
  function render(message = '', given?: PcState) {
    let s = given; if (!s) try { s = JSON.parse(bridge?.pcState?.() || 'null'); } catch { /* old app */ }
    if (!s) { $('pc-note').textContent = 'A newer Friday app is needed to connect a PC.'; return; }
    $('pc-code-row').hidden = $('pc-connect').hidden = s.paired; $('pc-leave').hidden = $('pc-more').hidden = !s.paired;
    $('pc-note').textContent = message || (!s.paired ? 'No PC is connected yet.' : s.online ? `Connected to ${s.pc}.` : s.problem || `Looking for ${s.pc}...`);
    const today = dayOf(), items = s.items || [], order = (i: Item) => `${i.time || '99'}${i.at}`;
    list($('pc-plan'), items.filter(i => i.kind === 'plan' && i.day === today).sort((a, b) => order(a).localeCompare(order(b))), 'Nothing planned for today.', i => i.done);
    list($('pc-goal'), items.filter(i => i.kind === 'goal'), 'No goals yet.', i => i.days.includes(today));
    list($('pc-note-list'), items.filter(i => i.kind === 'note').sort((a, b) => b.at - a.at).slice(0, 50), 'No notes yet.', null);
    $('pc-answers').textContent = ''; for (const a of [...(s.asks || [])].reverse().slice(0, 3)) { const p = document.createElement('p'); p.textContent = `${a.text}: ${a.answer || 'waiting for the PC...'}`; $('pc-answers').append(p); }
  }
  $('pc-connect').onclick = () => {
    const box = $<HTMLInputElement>('pc-code'), code = box.value.trim(); if (!code) { render('Type the code from the PC screen first.'); return; }
    if (!bridge?.pcConnect) { render(); return; }
    $('pc-note').textContent = 'Connecting...'; bridge.pcConnect(code);
  };
  $('pc-leave').onclick = () => { if (confirm('Disconnect the PC? The plan, goals and notes stay on the PC.')) bridge?.pcConnect?.(''); };
  $('pc-file').onclick = () => { if (bridge?.pcSendFile) bridge.pcSendFile(); else notice('A newer Friday app is needed.'); };
  const ask = () => { const box = $<HTMLInputElement>('pc-ask'); if (!box.value.trim()) return; if (bridge?.pcAsk?.(box.value)) box.value = ''; render(); };
  $('pc-ask-send').onclick = ask; $('pc-ask').onkeydown = e => { if (e.key === 'Enter') ask(); };
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-page="pc"] [data-add]')) b.onclick = () => {
    const kind = b.dataset.add as Item['kind'], box = $<HTMLInputElement>(`pc-${kind}-text`), time = $<HTMLInputElement>('pc-plan-time');
    if (change({ kind, text: box.value.trim(), ...(kind === 'plan' ? { day: dayOf(), time: time.value } : {}) })) { box.value = ''; if (kind === 'plan') time.value = ''; }
  };
  render();
  return { render, event(e: any) { if (!e.message && e.state?.paired) $<HTMLInputElement>('pc-code').value = ''; render(String(e.message || ''), e.state); } };
}
