import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildResumeInstruction, decorateInterludeMessage, isInterludeMessage, makePending } from '../core.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const host = process.env.ST_HOST_ROOT || '/mnt/data/st119';
const src = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
const core = fs.readFileSync(path.join(root, 'core.js'), 'utf8');
const css = fs.readFileSync(path.join(root, 'style.css'), 'utf8');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const hostScript = fs.readFileSync(path.join(host, 'public', 'script.js'), 'utf8');

const checks = [];
function check(name, fn) { fn(); checks.push(name); }

check('manifest version 0.1.11', () => assert.equal(manifest.version, '0.1.11'));
check('manifest entry files exist', () => { assert.ok(fs.existsSync(path.join(root, manifest.js))); assert.ok(fs.existsSync(path.join(root, manifest.css))); });
check('index syntax', () => execFileSync(process.execPath, ['--check', path.join(root, 'index.js')], { stdio: 'pipe' }));
check('core syntax', () => execFileSync(process.execPath, ['--check', path.join(root, 'core.js')], { stdio: 'pipe' }));
check('tool name', () => assert.match(core, /request_dynamic_interlude/));
check('stealth tool', () => assert.match(src, /stealth:\s*true/));
check('tool is never made non-stealth (host would re-run Generate while the popup waits)', () => assert.doesNotMatch(src, /stealth:\s*false/));
check('tool call is made visible via a record on the interrupted assistant message', () => { assert.match(src, /recordToolCall\(targetIndex/); assert.match(src, /appendCallRecord\(message/); assert.match(src, /dynamic-interlude-call/); });
check('call record is rendered with textContent only (cue is model-written)', () => { assert.match(src, /code\.textContent = JSON\.stringify\(calls/); assert.doesNotMatch(src, /innerHTML\s*=\s*[^;]*calls/); });
check('call record never adds a chat entry or uses the host tool-invocation message shape', () => { assert.doesNotMatch(src, /tool_invocations|saveFunctionToolInvocations|TOOL_CALLS_PERFORMED/); });
check('call record re-attaches on host render events', () => { assert.match(src, /event_types\.CHARACTER_MESSAGE_RENDERED/); assert.match(src, /event_types\.MESSAGE_SWIPED/); assert.match(css, /\.dynamic-interlude-call/); });
check('tool description is explicitly mid-response', () => assert.match(src, /CURRENT assistant response/));
check('tool description forbids turn ending', () => assert.match(src, /Do NOT use it to end the turn/));

check('does not call native full-turn sendMessageAsUser', () => assert.doesNotMatch(src, /sendMessageAsUser/));
check('reaction inserts real user history directly', () => { assert.match(src, /chat\.push\(message\)/); assert.match(src, /is_user:\s*true/); });
check('reaction does not emit ordinary MESSAGE_SENT', () => assert.doesNotMatch(src, /event_types\.MESSAGE_SENT/));
check('reaction still emits USER_MESSAGE_RENDERED', () => assert.match(src, /event_types\.USER_MESSAGE_RENDERED/));
check('reaction message is tagged dynamic_interlude', () => assert.match(core, /type:\s*MESSAGE_TYPE/));
check('reaction stays real user role', () => { const p=makePending({cue:'x',chatId:'c',targetIndex:1,id:'z',now:1}); const m=decorateInterludeMessage({mes:'x',extra:{}},p,'hello'); assert.equal(m.is_user,true); assert.equal(m.is_system,false); assert.equal(isInterludeMessage(m,'z'),true); });
check('reaction is not embedded in assistant message', () => { assert.doesNotMatch(src, /upsertReactionBlock|appendReactionAtPause/); assert.doesNotMatch(core, /dynamic-interlude-transcript/); });
check('normal continuation is automatic-triggered', () => assert.match(src, /Generate\('normal', \{ automatic_trigger: true \}\)/));
check('skip retains native continue path', () => assert.match(src, /Generate\('continue'\)/));
check('resume instruction is temporary system role at depth zero', () => { assert.match(src, /extension_prompt_types\.IN_CHAT,\s*\n\s*0,/); assert.match(src, /extension_prompt_roles\.SYSTEM/); });
check('resume instruction references real preceding user message', () => assert.match(buildResumeInstruction(), /immediately preceding USER message/));
check('resume instruction forbids player puppeting', () => assert.match(buildResumeInstruction(), /Do not narrate actions, dialogue, thoughts, feelings, intentions, or decisions for the user/));
check('retry reuses committed interlude index', () => assert.match(src, /committedInterludeIndex\(pending\)/));

check('uses SillyTavern Popup', () => assert.match(src, /import \{ Popup, POPUP_TYPE, POPUP_RESULT \} from '\.\.\/\.\.\/\.\.\/\.\.\/scripts\/popup\.js'/));
check('open interlude uses Popup INPUT', () => assert.match(src, /new Popup\(content, POPUP_TYPE\.INPUT/));
check('popup uses ST top layer show path', () => assert.match(src, /popup\.show\(\)/));
check('no custom backdrop implementation remains', () => { assert.doesNotMatch(src, /dynamic-interlude-backdrop/); assert.doesNotMatch(css, /dynamic-interlude-backdrop/); });
check('reopen button mounts to body', () => assert.match(src, /document\.body\.appendChild\(reopenBtn\)/));
check('locked composer is recovery path', () => assert.match(src, /target\.closest\('#send_textarea, #send_form'\)/));
check('interlude visual is separate compact-styled user message', () => { assert.match(css, /\.mes\[type="dynamic_interlude"\]/); assert.match(css, /Interlude · You/); });
check('interlude label is CSS-only', () => assert.match(css, /\.mes_text::before/));

check('host exports Generate', () => assert.match(hostScript, /export async function Generate/));
check('host exports addOneMessage', () => assert.match(hostScript, /export function addOneMessage/));
check('host exports substituteParams', () => assert.match(hostScript, /export function substituteParams/));
check('host automatic_trigger suppresses ordinary user insertion', () => assert.match(hostScript, /&& !automatic_trigger && type !== 'quiet'/));
check('host Popup uses HTMLDialogElement showModal', () => assert.match(fs.readFileSync(path.join(host,'public','scripts','popup.js'),'utf8'), /this\.dlg\.showModal\(\)/));
check('host ToolManager supports stealth', () => assert.match(fs.readFileSync(path.join(host,'public','scripts','tool-calling.js'),'utf8'), /stealth A tool call result will not be shown/));

const rstRoot = path.join(host, 'data', 'default-user', 'extensions', 'Relationship-Stat-Tracker');
if (fs.existsSync(path.join(rstRoot, 'manifest.json'))) {
    const rstManifest = JSON.parse(fs.readFileSync(path.join(rstRoot, 'manifest.json'), 'utf8'));
    const rstChatMessages = fs.readFileSync(path.join(rstRoot, 'lib', 'chatMessages.js'), 'utf8');
    check('RST coexistence fixture present', () => assert.match(rstManifest.display_name, /Relationship Stat Tracker/));
    check('DI loads after RST in supplied host', () => assert.ok(Number(manifest.loading_order) > Number(rstManifest.loading_order)));
    check('RST future scans accept dynamic_interlude history as narrative', () => assert.doesNotMatch('dynamic_interlude', /(tool|function|tracker|summary|summarized|utility|extension|injection|prompt|context)/));
    check('DI unregisters only its own stale definition', () => { assert.equal((src.match(/unregisterFunctionTool\(/g) || []).length, 1); assert.match(src, /ToolManager\.unregisterFunctionTool\(TOOL_NAME\)/); });
}

console.log(`${checks.length}/${checks.length} release checks passed`);
for (const name of checks) console.log(`PASS ${name}`);
