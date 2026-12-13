// Rodar: node --test server/emailRules.test.ts
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEmailFromSms, emailFooterProblem } from './emailRules.ts';
import { buildRawEmail, isValidEmail } from './gmailSender.ts';
import { applyFirstOffers, sanitizeFirstOffers } from './autopilotFirst.ts';
import { emptyState } from './autopilotStore.ts';

test('e-mail tira o STOP do SMS e leva endereço e descadastro', () => {
  const text = buildEmailFromSms('Hi Ann, your first cleaning is $230.\n\nReply STOP to opt out.', '123 Main St, Danbury, CT 06810', { senderName: 'Maria', businessName: 'Brilho Limpezas' });
  assert.ok(!/Reply STOP/.test(text));
  assert.match(text, /\$230/);
  assert.match(text, /123 Main St, Danbury, CT 06810/);
  assert.match(text, /unsubscribe/);
  assert.ok(!text.includes('—'), 'sem travessão');
  assert.match(text, /\nMaria\nBrilho Limpezas\n/, 'assina com os nomes da empresa');
  assert.match(text, /\nBrilho Limpezas, 123 Main St/);
});

test('rodapé vazio ou incompleto bloqueia', () => {
  assert.ok(emailFooterProblem(''));
  assert.ok(emailFooterProblem('Danbury'));
  assert.equal(emailFooterProblem('PO Box 12, Danbury, CT 06810'), '');
});

test('MIME: cabeçalhos sem quebra de linha injetada e corpo em base64', () => {
  const raw = buildRawEmail({ from: 'dany@x.com', fromName: 'Dany Clean Pro', to: 'a@b.com\r\nBcc: evil@x.com', subject: 'Olá', text: 'Oi' });
  const decoded = Buffer.from(raw, 'base64url').toString('utf8');
  assert.ok(!/\r\nBcc:/.test(decoded));
  assert.match(decoded, /Subject: =\?UTF-8\?B\?/);
  assert.match(decoded, /List-Unsubscribe: <mailto:dany@x.com\?subject=unsubscribe>/);
  assert.ok(isValidEmail('a@b.com'));
  assert.ok(!isValidEmail('a@b'));
});

test('lead só com e-mail vira item; quem pediu para não receber, não', () => {
  const norm = () => '';
  const offers = sanitizeFirstOffers(
    [
      { leadId: 'E1', phone: '', email: 'Ann@Mail.com', leadName: 'Ann', createdAt: '2026-12-09T15:00:00Z', textEn: 'Hi Ann, $230.', textPt: '', warning: '' },
      { leadId: 'E2', phone: '', email: 'bob@mail.com', leadName: 'Bob', createdAt: '2026-12-09T15:00:00Z', textEn: 'Hi Bob, $230.', textPt: '', warning: '' },
    ],
    norm,
    () => false
  );
  const s = emptyState('2026-12-09');
  s.emailStopped['bob@mail.com'] = '2026-12-01T00:00:00Z';
  const r = applyFirstOffers(s, offers, new Set(), new Date('2026-12-09T16:00:00Z'));
  assert.equal(r.created, 1);
  const it = Object.values(s.items)[0];
  assert.equal(it.email, 'ann@mail.com');
  assert.equal(it.phone, '');
  assert.equal(r.skipped.E2, 'pediu para não receber e-mail');
});
