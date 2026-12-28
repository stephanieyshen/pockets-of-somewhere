// Claude API from the browser. The key is the user's own, kept in the trip (like the Google Maps key), sent only to api.anthropic.com.
import { trip } from './store.js';

export const MODEL = 'claude-opus-5-5';
const ENDPOINT = localStorage.getItem('pos.ai.endpoint') || 'https://api.anthropic.com/v1/messages';

export function key() { return (trip.aiKey || '').trim(); }
export function enabled() { return !!key(); }

// One turn with Claude, streamed. Resumes paused turns (server tools) itself.
// opts: { system, messages, tools, schema, maxTokens, effort, onProgress(text) }
// Returns { text, json, content, stop, usage }.
export async function ask(opts) {
  const k = key();
  if (!k) throw new Error('No Claude API key. Add one under Settings.');
  const messages = [...opts.messages];
  const headers = {
    'content-type': 'application/json',
    'x-api-key': k,
    'anthropic-version': '2026-10-21',
    'anthropic-dangerous-direct-browser-access': 'true',
    'anthropic-beta': 'server-side-fallback-2026-07-01',
  };
  const body = {
    model: MODEL,
    max_tokens: opts.maxTokens || 32000,
    stream: true,
    fallbacks: 'default',
    system: opts.system,
    messages,
    output_config: { effort: opts.effort || 'high' },
  };
  if (opts.schema) body.output_config.format = { type: 'json_schema', schema: opts.schema };
  if (opts.tools) body.tools = opts.tools;
  const usage = { input: 0, output: 0, searches: 0 };
  let container = null;
  for (let round = 0; round < 6; round++) {
    if (container) body.container = container;
    const res = await fetch(ENDPOINT, { method: 'POST', headers, body: JSON.stringify(body) });
    if (!res.ok) throw new Error(await describeError(res));
    const msg = await readStream(res, opts.onProgress, usage);
    if (msg.container) container = msg.container;
    if (msg.stop === 'pause_turn') { messages.push({ role: 'assistant', content: msg.content }); continue; }
    if (msg.stop === 'refusal') throw new Error('Claude declined this request.');
    if (msg.stop === 'max_tokens') throw new Error('The answer was cut off (too long). Try again with a smaller spreadsheet or fewer days.');
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    let json = null;
    if (opts.schema) {
      try { json = JSON.parse(text); } catch { json = looseJSON(text); }
      if (!json) throw new Error('Claude did not return readable JSON.');
    }
    return { text, json, content: msg.content, stop: msg.stop, usage };
  }
  throw new Error('Claude kept searching without finishing. Try again.');
}

async function describeError(res) {
  let detail = '';
  try { const j = await res.json(); detail = j.error?.message || JSON.stringify(j); } catch { detail = await res.text().catch(() => ''); }
  if (res.status === 401) return 'Claude rejected the API key. Check it under Settings.';
  if (res.status === 403) return `Not allowed: ${detail}`;
  if (res.status === 429) return 'Claude is rate limited right now. Wait a minute and try again.';
  if (res.status === 529 || res.status === 503) return 'Claude is overloaded. Try again shortly.';
  return `Claude error ${res.status}: ${detail}`.slice(0, 300);
}

// Parses the SSE stream back into the message's content blocks, so a paused turn can be sent back unchanged.
async function readStream(res, onProgress, usage) {
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  const blocks = [];
  const partial = {};
  let stop = null, container = null, buf = '', chars = 0, lastTick = 0;
  const tick = (note) => {
    const now = Date.now();
    if (onProgress && (note || now - lastTick > 400)) { lastTick = now; onProgress(note || `${(chars / 1000).toFixed(1)}k characters so far`); }
  };
  const handle = (ev) => {
    if (ev.type === 'message_start') { container = ev.message?.container || null; usage.input += ev.message?.usage?.input_tokens || 0; }
    else if (ev.type === 'content_block_start') {
      const b = { ...ev.content_block };
      if (b.type === 'server_tool_use' || b.type === 'tool_use') { partial[ev.index] = ''; if (b.name === 'web_search') { usage.searches++; tick('Searching the web…'); } }
      if (b.type === 'text') b.text = b.text || '';
      if (b.type === 'thinking') { b.thinking = b.thinking || ''; tick('Thinking…'); }
      if (/tool_result$/.test(b.type)) tick('Reading results…');
      blocks[ev.index] = b;
    } else if (ev.type === 'content_block_delta') {
      const b = blocks[ev.index]; const d = ev.delta;
      if (!b || !d) return;
      if (d.type === 'text_delta') { b.text += d.text; chars += d.text.length; tick(); }
      else if (d.type === 'input_json_delta') partial[ev.index] += d.partial_json;
      else if (d.type === 'thinking_delta') b.thinking += d.thinking;
      else if (d.type === 'signature_delta') b.signature = d.signature;
      else if (d.type === 'citations_delta') (b.citations = b.citations || []).push(d.citation);
    } else if (ev.type === 'content_block_stop') {
      const b = blocks[ev.index];
      if (b && ev.index in partial) { try { b.input = partial[ev.index] ? JSON.parse(partial[ev.index]) : {}; } catch { b.input = {}; } delete partial[ev.index]; }
    } else if (ev.type === 'message_delta') { stop = ev.delta?.stop_reason || stop; if (ev.container) container = ev.container; usage.output += ev.usage?.output_tokens || 0; }
    else if (ev.type === 'error') throw new Error(ev.error?.message || 'stream error');
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      const data = chunk.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).trim()).join('');
      if (!data) continue;
      let ev; try { ev = JSON.parse(data); } catch { continue; }
      handle(ev);
    }
  }
  return { content: blocks.filter(Boolean), stop, container };
}

function looseJSON(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(text.slice(a, b + 1)); } catch { return null; }
}

export function costNote(usage) {
  const usd = (usage.input * 4 + usage.output * 20) / 1e6 + usage.searches * 0.01;
  return `about $${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;
}
