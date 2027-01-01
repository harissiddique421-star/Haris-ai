/** Echo's page on the PC: what Friday has learned, what is being made, and what waits for a yes. Every number comes from the engine. */
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Echo, EchoJob, EchoView } from '../../mission/echo/echo';
import { betterWords, factWords, isOver, JOB_WORDS, SKILL_WORDS } from '../../mission/echo/words';
import type { SkillView } from '../../mission/skills';
import type { ModelReport } from '../../models/compat';
import { send } from './useHub';

type Data = EchoView & { models: ModelReport }; type Detail = ReturnType<Echo['skill']>;
const say = (e: unknown) => e instanceof Error ? e.message : String(e), when = (t: string) => new Date(t).toLocaleString('en-US', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const Line = ({ a, sub, b, children }: { a: string; sub?: string; b?: string; children?: ReactNode; key?: unknown }) => <div className="line"><span>{a}{sub && <small className="soft"> {sub}</small>}</span>{b && <b>{b}</b>}{children}</div>;

export function EchoWork({ shown, want, onSay, onBusy }: { shown: boolean; want?: string; onSay(text: string): void; onBusy(busy: boolean): void }) {
  const [v, setV] = useState<Data | null>(null), [open, setOpen] = useState(''), [more, setMore] = useState<Detail | null>(null), [note, setNote] = useState(''), [wait, setWait] = useState(''), calls = useRef({ onSay, onBusy }), known = useRef<Map<string, string> | null>(null); calls.current = { onSay, onBusy };
  const load = useCallback(async () => {
    try {
      const d = await send<Data>('/api/echo'); setV(d); calls.current.onBusy(d.counts.developing > 0);
      const before = known.current; known.current = new Map(d.jobs.map(j => [j.id, j.state]));
      for (const j of d.jobs) if (before?.has(j.id) && before.get(j.id) !== j.state && isOver(j) && j.by !== 'mission') calls.current.onSay(`${JOB_WORDS[j.state]}. ${j.report}`);
    } catch (e) { setNote(say(e)); }
  }, []);
  const busy = !!v?.counts.developing;
  useEffect(() => { if (!shown && !busy) return; void load(); const t = setInterval(() => void load(), busy ? 1200 : 4000); return () => clearInterval(t); }, [shown, busy, load]);
  const look = useCallback(async (id: string) => { setOpen(id); setMore(null); if (id) try { setMore(await send<Detail>(`/api/echo/skill/${encodeURIComponent(id)}`)); } catch (e) { setNote(say(e)); } }, []);
  const learn = useCallback(async (text: string) => { try { await send('/api/echo/learn', { want: text }); setNote('Echo started. It is not learned yet.'); } catch (e) { setNote(say(e)); } await load(); }, [load]);
  const asked = useRef(''); useEffect(() => { if (want && asked.current !== want) { asked.current = want; void learn(want); } }, [want, learn]);
  const act = async (s: SkillView, what: string, extra = {}) => { setWait(s.id); try { const r = await send<{ text: string }>('/api/echo/skill', { id: s.id, act: what, ...extra }); setNote(r.text); } catch (e) { setNote(say(e)); } setWait(''); await load(); if (open === s.id) void look(what === 'remove' ? '' : s.id); };
  const save = async (id = '') => { try { const f = await send<unknown>(`/api/echo/export${id ? `?id=${encodeURIComponent(id)}` : ''}`), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(f, null, 2)], { type: 'application/json' })); a.download = `friday-${id || 'skills'}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } catch (e) { setNote(say(e)); } };
  const bring = async (file?: File) => { if (!file) return; try { let f: unknown; try { f = JSON.parse(await file.text()); } catch { throw new Error('This is not a file with Friday skills.'); } const r = await send<{ taken: Array<{ name: string; result: string; why: string }> }>('/api/echo/import', f); setNote(r.taken.map(x => `${x.name}: ${x.result}. ${x.why}`).join(' ')); } catch (e) { setNote(say(e)); } await load(); };
  const btn = (text: string, go: () => void, main = false, off = false) => <button type="button" key={text} className={main ? 'btn main' : 'btn'} disabled={off} onClick={go}>{text}</button>;
  const submit = (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); const f = e.currentTarget.elements.namedItem('t') as HTMLInputElement, t = f.value.trim(); if (!t) return; f.value = ''; void learn(t); };
  const job = (j: EchoJob) => <div key={j.id} className="echo-item"><Line a={j.want} sub={j.by === 'mission' ? 'Asked by a mission' : j.by === 'echo' ? 'Echo noticed it' : ''} b={JOB_WORDS[j.state]} /><p className="soft">{j.report || j.steps[j.steps.length - 1]?.text}</p>
    <details><summary>What happened{j.tries > 1 ? `, ${j.tries} tries` : ''}</summary>{j.steps.map((s, i) => <Line key={i} a={s.text} b={v!.team.find(t => t.id === s.agent)?.name} />)}</details>{!isOver(j) && <div className="row">{btn('Stop', () => void send('/api/echo/cancel', { id: j.id }).then(load))}</div>}</div>;
  const skill = (s: SkillView) => <div key={s.id} className="echo-item">
    <div className="line"><button type="button" className="grow" aria-expanded={open === s.id} onClick={() => void look(open === s.id ? '' : s.id)}><span>{s.name}<small className="soft">{s.does}</small></span></button><b>{SKILL_WORDS[s.status]}</b></div>
    {s.why && s.status !== 'verified' && <p className="soft">{s.why}</p>}
    {s.next ? <div role="alert"><p>A better version is ready. {betterWords(s.next)}</p><div className="row">{btn('Use the new version', () => void act(s, 'approve'), true, !!wait)}{btn('Keep the old one', () => void act(s, 'refuse'), false, !!wait)}{open !== s.id && btn('See the change', () => void look(s.id))}</div></div>
      : s.status === 'waiting' && <div className="row">{btn('Test and use it', () => void act(s, 'approve'), true, !!wait)}{btn('Do not keep it', () => void act(s, 'refuse'), false, !!wait)}</div>}
    {open === s.id && <div className="echo-more"><p className="soft">{factWords(s)}</p>{more?.id === s.id && <>
      {more.usedBy.length > 0 && <p className="soft">Used by {more.usedBy.join(', ')}.</p>}{more.findings.map(f => <p key={f} className="alert">{f}</p>)}
      {more.runs.length > 0 && <details><summary>Last uses</summary>{more.runs.map((r, i) => <Line key={i} a={`${when(r.at)}, version ${r.rev}`} sub={r.error} b={r.ok ? `Worked, ${r.ms} ms` : 'Did not work'} />)}</details>}
      <details><summary>Code and tests</summary><pre className="echo-code">{more.code}</pre>{more.proposed && <><p className="soft">The new version:</p><pre className="echo-code">{more.proposed}</pre></>}{more.testCases.map((t, i) => <Line key={i} a={t.name} sub={`${JSON.stringify(t.input).slice(0, 200)} gives ${t.expect === undefined ? 'live data' : JSON.stringify(t.expect).slice(0, 200)}`} />)}</details></>}
      {s.versions.map(o => <Line key={o.rev} a={`Version ${o.rev}, ${when(o.at)}`} sub={o.uses ? `worked ${o.uses - o.failures} of ${o.uses}` : undefined}>{btn('Go back to it', () => void act(s, 'restore', { rev: o.rev }), false, !!wait)}</Line>)}
      <div className="row">{s.status !== 'waiting' && <>{btn('Test again', () => void act(s, 'test'), false, !!wait)}{!s.next && s.status !== 'disabled' && btn('Improve', () => void act(s, 'improve'), false, !!wait)}{s.status === 'disabled' ? btn('Switch on', () => void act(s, 'enable'), false, !!wait) : btn('Switch off', () => void act(s, 'disable'), false, !!wait)}</>}{btn('Save as a file', () => void save(s.id))}{more?.id === s.id && btn('Copy its page', () => void navigator.clipboard.writeText(more.page).then(() => setNote('Copied.'), () => setNote('Copying did not work.')))}{btn('Remove', () => { if (confirm(`Remove "${s.name}"? Its versions go too.`)) void act(s, 'remove'); }, false, !!wait)}</div></div>}</div>;
  if (!v) return <p className="soft" role="status">{note || 'Loading'}</p>;
  const c = v.counts, live = v.jobs.filter(j => !isOver(j)), old = v.jobs.filter(isOver), m = v.models;
  return <div className="echo">
    <p className="soft">Echo makes a small skill when Friday lacks one: an exact calculation, a check, or a change of data. It counts as learned only after its tests passed.</p>
    <form className="field" onSubmit={submit}><input name="t" aria-label="What should Friday learn?" placeholder="Work out the margin from cost and sale price" autoComplete="off" maxLength={2000} /><button className="btn main">Learn it</button></form>
    <p role="status" className="echo-note">{note}</p>
    {live.length > 0 && <><h3>Being made now</h3>{live.map(job)}</>}
    <h3>Skills</h3>{c.total ? <p className="soft">{[`${c.total} in all`, `${c.verified} tested and in use`, c.waiting && `${c.waiting} waiting for your yes`, c.failing && `${c.failing} not used now`, c.disabled && `${c.disabled} switched off`].filter(Boolean).join(', ')}</p> : <p className="soft">No skills yet. Teach one above, or start a mission: it makes what it needs.</p>}
    {[...v.skills].sort((a, b) => Number(!!b.next || b.status === 'waiting') - Number(!!a.next || a.status === 'waiting')).map(skill)}
    <div className="row">{c.total > 0 && btn('Save all as a file', () => void save())}<label className="btn">Add from a file<input type="file" accept=".json,application/json" className="hidden-file" onChange={e => { void bring(e.target.files?.[0]); e.target.value = ''; }} /></label></div>
    {old.length > 0 && <details><summary>Earlier requests ({old.length})</summary>{old.slice(0, 12).map(job)}</details>}
    <details><summary>Testing room and security</summary>
      <Line a="Running now" b={v.lab.active.length ? v.lab.active.map(a => a.skill).join(', ') : 'Nothing'} /><Line a="Runs since Friday started" sub={`${v.lab.failed} did not work, ${v.lab.stopped} stopped at a limit`} b={String(v.lab.runs)} /><Line a="Most memory one run used" b={v.lab.maxKb ? `${v.lab.maxKb} KB` : 'Nothing measured yet'} /><Line a="What a run may use" b={`${v.lab.limits.ms} ms, ${v.lab.limits.memoryMb} MB, no files, no internet`} />
      <Line a="Uses in real work" sub={v.stats.failures ? `${v.stats.failures} did not work` : undefined} b={String(v.stats.uses)} /><Line a="AI calls for the requests shown here" b={String(v.stats.calls)} />
      {v.security.length ? v.security.map((s, i) => <p key={i} className="alert">{s.skill}: {s.finding}</p>) : <p className="soft">The security check knows no problem in these skills. That is not a promise that nothing is wrong.</p>}
      {v.lab.recent.slice(0, 8).map((r, i) => <Line key={i} a={`${r.skill}, ${r.why}`} sub={r.error} b={`${r.ok ? 'Worked' : 'Did not work'}, ${r.ms} ms${r.kb ? `, ${r.kb} KB` : ''}`} />)}</details>
    <details><summary>AI models</summary>{m.work.map(w => <Line key={w.task} a={w.label} sub={w.uses ? [w.uses.where === 'local' ? 'on this PC' : 'in the cloud', `${Math.round(w.uses.context / 1000)}k context`, w.uses.calls ? `${w.uses.calls} calls, ${w.uses.failures} failed${w.uses.avgMs ? `, about ${(w.uses.avgMs / 1000).toFixed(1)} s` : ''}` : 'not used since Friday started', w.uses.cost !== null ? `about $${w.uses.cost}` : '', w.uses.trouble, w.instead.length ? `then ${w.instead.join(', ')}` : 'nothing stands in for it'].filter(Boolean).join(', ') : 'No model for this is set up'} b={w.uses?.name ?? 'None'} />)}<Line a="This PC" b={`${m.computer.cpus} processors, ${m.computer.memoryGb} GB memory, ${m.computer.freeGb} GB free`} />{m.note && <p className="soft">{m.note}</p>}</details>
    <details><summary>Echo's agents</summary>{v.team.map(t => <Line key={t.id} a={t.name} sub={t.does} b={t.how} />)}</details>
    <details><summary>Log</summary>{v.log.length ? v.log.map((l, i) => <Line key={i} a={l.text} b={when(l.at)} />) : <p className="soft">Nothing yet.</p>}</details>
    <label className="line echo-auto"><input type="checkbox" checked={v.auto} onChange={e => void send('/api/echo/auto', { on: e.target.checked }).then(load)} /><span>Work on a better version when a skill fails twice. You still decide if it is used.</span></label></div>;
}
