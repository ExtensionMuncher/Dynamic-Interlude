import assert from 'node:assert/strict';
import {
  MESSAGE_TYPE, normalizeCue, normalizeReaction, buildResumeInstruction,
  buildSkipResumeInstruction, makePending, decorateInterludeMessage,
  isInterludeMessage,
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

console.log('core tests passed');
