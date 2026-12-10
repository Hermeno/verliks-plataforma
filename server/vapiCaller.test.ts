// Rodar: node --test server/vapiCaller.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCallFirstMessage, buildOutboundCallRules, withOutboundRules } from './vapiCaller.ts';

test('abertura da ligação de saída diz o formulário do Facebook e o serviço', () => {
  const m = buildCallFirstMessage('Michael Smith', 'form', 'Facebook', 'Deep clean');
  assert.match(m, /^Hi Michael, this is the Dany Clean Pro assistant\. I'm calling because you filled out the form on our Facebook ad asking about a deep cleaning quote/);
  assert.match(m, /may be recorded/);
  assert.match(buildCallFirstMessage('Ann', 'callback', 'Site', ''), /you asked us to give you a call about the cleaning quote/);
  assert.match(buildCallFirstMessage('', 'form', 'Site', ''), /^Hi, .*form on our website/);
});

test('regras de saída: nome no máximo 2 vezes, sem agradecer toda hora, objeções e fotos', () => {
  const r = buildOutboundCallRules('form', 'the form on our Facebook ad', 'Service: Deep clean');
  assert.match(r, /at most once more/);
  assert.match(r, /Do not repeat "thank you"/);
  assert.match(r, /at least 3 photos/);
  assert.match(r, /Never say you are a person/);
  assert.match(r, /WHAT WE KNOW:\nService: Deep clean/);
});

test('soma as regras ao prompt do assistente sem perder o resto', () => {
  const m = withOutboundRules({ provider: 'openai', messages: [{ role: 'system', content: 'BASE' }] }, 'RULES');
  assert.equal(m.provider, 'openai');
  assert.equal(m.messages?.[0].content, 'BASE\n\nRULES');
  assert.equal(withOutboundRules({}, 'R').messages?.[0].content, 'R');
});
