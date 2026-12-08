import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import * as core from '../core.js';

// Contract harness, not a running SillyTavern instance. Executes the complete
// extension module body with injected host bindings and the host's documented
// registration/advertisement semantics (stealth only affects invocation).
const source = fs.readFileSync(new URL('../index.js', import.meta.url), 'utf8')
    .replace(/^import\s+\{[\s\S]*?\}\s+from\s+['"][^'"]+['"];\s*/gm, '');
const toolName = core.TOOL_NAME;
function fixture({ failRegistration = false } = {}) {
    const registry = new Map();
    const events = new Map();
    const counters = { registrations: 0, dom: 0, writes: 0, failed: 0 };
    const otherNames = ['lookup_relationship_stats', 'search_core_memories', 'librarian_view_index', 'librarian_read_entries', 'query_timeline_chapter', 'query_timeline_chapters', 'scene_archivist_search_evidence', 'scene_archivist_open_source', 'scene_archivist_open_unit'];
    function definition(d) {
        return { ...d, toFunctionOpenAI: () => ({ type: 'function', function: { name: d.name, description: d.description, parameters: d.parameters } }) };
    }
    for (const name of otherNames) registry.set(name, definition({ name, stealth: false, shouldRegister: () => true }));
    let fail = failRegistration;
    const manager = {
        get tools() { return [...registry.values()]; },
        registerFunctionTool(d) {
            if (fail) { fail = false; counters.failed++; throw Error('not ready'); }
            counters.registrations++;
            registry.set(d.name, definition(d));
        },
        async registerFunctionToolsOpenAI(data) {
            const tools = [];
            for (const tool of this.tools) {
                if (await tool.shouldRegister()) tools.push(tool.toFunctionOpenAI());
            }
            if (tools.length) { data.tools = tools; data.tool_choice = 'auto'; }
        },
    };
    const event_types = Object.fromEntries(['APP_READY','CHAT_CHANGED','GENERATION_STARTED','EXTENSION_SETTINGS_LOADED'].map(n => [n,n]));
    let currentChat = 'chat-a';
    const chat = [{is_user:false,is_system:false,mes:'assistant prose'}];
    const chat_metadata = {};
    const errors = [];
    const context = vm.createContext({ ...core, chat, chat_metadata, ToolManager: manager,
        window: { SillyTavern: { getContext: () => ({ ToolManager: manager }) } },
        getCurrentChatId: () => currentChat,
        event_types, eventSource: { on(type, handler) { if (!events.has(type)) events.set(type, []); events.get(type).push(handler); } },
        document: { getElementById() { counters.dom++; throw Error('UI unavailable in contract harness'); } },
        updateChatMetadata() { counters.writes++; }, saveMetadata() { counters.writes++; },
        clearTimeout, setTimeout, console: { info() {}, warn() {}, error(...args) { errors.push(args); } },
    });
    vm.runInContext(source, context, {filename:'index.js'});
    return { registry, manager, counters, chat, chat_metadata, otherNames, errors,
        setPending(pending) { chat_metadata[core.META_KEY] = {pending}; },
        setChat(id) { currentChat = id; },
        setResume(value) { vm.runInContext(`resumeInFlight = ${Boolean(value)}`, context); },
        async emit(name) { for (const fn of events.get(name) || []) await fn(); },
        async payload() { const d = {}; await manager.registerFunctionToolsOpenAI(d); return d; },
        async names() { return (await this.payload()).tools.map(t=>t.function.name); },
    };
}
const validPending = (overrides={}) => ({chatId:'chat-a',targetIndex:0,id:'pending',...overrides});
test('advertises without APP_READY, UI, or metadata writes, alongside all nine fixture tools', async()=>{
    const f=fixture(); const p=await f.payload();
    assert.equal(p.tool_choice,'auto');
    assert.deepEqual(p.tools.map(t=>t.function.name),[...f.otherNames,toolName]);
    const d=p.tools.at(-1).function;
    assert.match(d.description,/CURRENT assistant response/);
    assert.equal(d.parameters.type,'object');
    assert.equal(d.parameters.properties.cue.type,'string');
    assert.equal(d.parameters.required[0],'cue');
    assert.equal(f.registry.get(toolName).stealth,true);
    assert.equal(f.counters.dom,0); assert.equal(f.counters.writes,0);
});
test('registration survives failed initial registration and retries at generation start',async()=>{
    const f=fixture({failRegistration:true}); assert.equal(f.registry.has(toolName),false);
    await f.emit('GENERATION_STARTED'); assert.ok((await f.names()).includes(toolName));
    assert.equal(f.counters.dom,0); assert.equal(f.counters.writes,0);
});
test('missing registration is restored; repeated lifecycle events never duplicate or replace other tools',async()=>{
    const f=fixture(); const peers=f.otherNames.map(n=>f.registry.get(n));
    await f.emit('EXTENSION_SETTINGS_LOADED'); await f.emit('GENERATION_STARTED');
    assert.equal(f.counters.registrations,1); f.registry.delete(toolName);
    await f.emit('CHAT_CHANGED'); await f.emit('APP_READY'); await f.emit('GENERATION_STARTED');
    assert.equal(f.counters.registrations,2); assert.ok((await f.names()).includes(toolName));
    for(let i=0;i<peers.length;i++) assert.equal(f.registry.get(f.otherNames[i]),peers[i]);
    assert.equal(f.counters.writes,0);
});
test('pending eligibility is evaluated anew on every payload, including stale and foreign state',async()=>{
    const f=fixture();
    f.setPending(validPending()); assert.ok(!(await f.names()).includes(toolName));
    f.setChat('chat-b'); assert.ok((await f.names()).includes(toolName));
    f.setChat('chat-a'); f.setPending(validPending({targetIndex:999})); assert.ok((await f.names()).includes(toolName));
    f.setPending(validPending({targetIndex:null})); assert.ok((await f.names()).includes(toolName));
    f.setPending(validPending()); f.chat[0].is_user=true; assert.ok((await f.names()).includes(toolName));
    f.chat[0].is_user=false; f.chat[0].is_system=true; assert.ok((await f.names()).includes(toolName));
    f.chat[0].is_system=false; f.setPending(null); assert.ok((await f.names()).includes(toolName));
    assert.equal(f.counters.registrations,1);
});
test('resume blocks advertisement and direct invocation, then restores availability',async()=>{
    const f=fixture(); f.setResume(true); assert.ok(!(await f.names()).includes(toolName));
    assert.match(await f.registry.get(toolName).action({cue:'test'}),/already in progress/);
    f.setResume(false); assert.ok((await f.names()).includes(toolName)); assert.equal(f.counters.writes,0);
});
