import assert from 'node:assert/strict';
import {
  MESSAGE_TYPE, normalizeCue, normalizeReaction, buildResumeInstruction,
  buildSkipResumeInstruction, makePending, decorateInterludeMessage,
  isInterludeMessage, CALL_KEY, TOOL_NAME, MAX_CALL_RECORDS, makeCallRecord, appendCallRecord,
  getCallRecords, getVisibleCallRecords, callSummaryText, callSignature,
} from '../core.js';

assert.equal(normalizeCue('  hi  '), 'hi');
assert.match(normalizeCue(''), /React briefly/);
assert.equal(normalizeReaction(' a\r\nb '), 'a\nb');

const resume = buildResumeInstruction();
assert.match(resume, /immediately preceding USER message/);
assert.doesNotMatch(resume, /hello|reaction text/i);
assert.match(resume, /Do not narrate actions, dialogue, thoughts, feelings, intentions, or decisions for the user/);

const skip = buildSkipResumeInstruction();
assert.match(skip, /chose not to add a micro-reaction/);
assert.match(skip, /SAME assistant turn/);

const p = makePending({ cue: 'x', chatId: 'c', targetIndex: 3, id: 'id', now: 10 });
assert.equal(p.id, 'id');
assert.equal(p.chatId, 'c');
assert.equal(p.targetIndex, 3);
assert.equal(p.interludeMessageIndex, null);

const msg = { name: 'User', is_user: true, is_system: false, mes: 'raw', extra: { isSmallSys: true } };
decorateInterludeMessage(msg, p, '  *jerks back*  ');
assert.equal(msg.mes, '*jerks back*');
assert.equal(msg.extra.type, MESSAGE_TYPE);
assert.equal(msg.extra.isSmallSys, false);
assert.equal(msg.extra.dynamic_interlude.id, 'id');
assert.equal(msg.extra.dynamic_interlude.targetIndex, 3);
assert.equal(isInterludeMessage(msg), true);
assert.equal(isInterludeMessage(msg, 'id'), true);
assert.equal(isInterludeMessage(msg, 'other'), false);

// --- v0.1.11 visible tool-call record ---
const rec = makeCallRecord({ id: 'id', cue: '  <b>hi</b>  ', result: 'Paused', now: 0 });
assert.equal(rec.name, TOOL_NAME);
assert.equal(rec.displayName, 'Dynamic Interlude');
assert.equal(rec.parameters.cue, '<b>hi</b>'); // stored verbatim; the renderer uses textContent
assert.equal(rec.error, false);
assert.equal(rec.at, '1970-01-01T00:00:00.000Z');
assert.match(makeCallRecord({ cue: '' }).parameters.cue, /React briefly/);

const assistant = { is_user: false, mes: 'prose', extra: { keep: 1 } };
appendCallRecord(assistant, rec);
assert.equal(assistant.mes, 'prose'); // never touches the text the model sees
assert.equal(assistant.extra.keep, 1);
assert.equal(getCallRecords(assistant).length, 1);
assert.equal(assistant.extra[CALL_KEY][0].id, 'id');
assert.equal(getCallRecords({}).length, 0);
assert.equal(getCallRecords({ extra: { [CALL_KEY]: 'junk' } }).length, 0);

for (let i = 0; i < MAX_CALL_RECORDS + 3; i++) appendCallRecord(assistant, makeCallRecord({ id: `n${i}`, cue: 'c', now: i }));
assert.equal(getCallRecords(assistant).length, MAX_CALL_RECORDS);
assert.equal(getCallRecords(assistant).at(-1).id, `n${MAX_CALL_RECORDS + 2}`);
assert.throws(() => appendCallRecord(null, rec), TypeError);

// extra is shared by all swipes: only the current swipe's calls are shown
const swiped = { swipe_id: 1, extra: {} };
appendCallRecord(swiped, makeCallRecord({ id: 'a', cue: 'c', swipeId: 0 }));
appendCallRecord(swiped, makeCallRecord({ id: 'b', cue: 'c', swipeId: 1 }));
assert.deepEqual(getVisibleCallRecords(swiped).map(x => x.id), ['b']);
swiped.swipe_id = 0;
assert.deepEqual(getVisibleCallRecords(swiped).map(x => x.id), ['a']);
delete swiped.swipe_id; // never-swiped messages are swipe 0
assert.deepEqual(getVisibleCallRecords(swiped).map(x => x.id), ['a']);
assert.equal(getVisibleCallRecords({ extra: { dynamic_interlude_calls: [{ id: 'legacy' }] } }).length, 1); // untagged records show everywhere

assert.equal(callSummaryText([rec]), 'Tool calls: Dynamic Interlude');
assert.equal(callSummaryText([rec, rec]), 'Tool calls: Dynamic Interlude (2)');
assert.equal(callSignature([]), '');
assert.notEqual(callSignature([rec]), callSignature([rec, rec]));

console.log('core tests passed');
