import test from 'node:test';
import assert from 'node:assert/strict';
import {validName,webPage,samePage,TOKEN_RE,validStatus} from './protocol.js';
test('names, including Portuguese diacritics',()=>{for(const n of ['Maria da Silva','João D’Ávila','Ana-Maria Souza'])assert.equal(validName(n),true);});
test('rejects mixed identifying fields and ambiguous input',()=>{for(const n of ['Maria CPF 123','Maria\nSilva','<script>','123','',null,'A','A'.repeat(151)])assert.equal(validName(n),false);});
test('origin and path restrictions',()=>{
  const target={origin:'https://pec.example.test',pathname:'/lista'};
  assert.equal(samePage('https://pec.example.test/lista?filtro=hoje',target),true);
  for(const u of ['https://pec.example.test/login','https://other.test/lista','https://pec.example.test.evil.test/lista','javascript:alert(1)'])assert.equal(samePage(u,target),false);
  assert.equal(webPage('file:///tmp/x'),null); assert.equal(webPage('https://user:pw@pec.example.test/'),null);
});
test('pairing and acknowledgement vocabulary',()=>{
  assert.equal(TOKEN_RE.test('a'.repeat(64)),true);assert.equal(TOKEN_RE.test('a'.repeat(63)),false);
  assert.equal(validStatus('recebida'),true);assert.equal(validStatus('ok'),false);assert.equal(validStatus('impostor'),false);
});
