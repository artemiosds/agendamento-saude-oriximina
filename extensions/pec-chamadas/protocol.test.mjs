import test from 'node:test';
import assert from 'node:assert/strict';
import {validName,webPage,samePage,TOKEN_RE,validStatus,roomState} from './protocol.js';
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


test('authorized room list preserves IDs and chosen destination',()=>{
  const result=roomState({status:'ready',unitName:'UBS Teste',rooms:[{id:'r1',nome:'Sala 1',secret:'omit'},{id:'r2',nome:'Sala 2'}],roomId:'r2'});
  assert.deepEqual(result,{status:'ready',unitName:'UBS Teste',rooms:[{id:'r1',nome:'Sala 1'},{id:'r2',nome:'Sala 2'}],roomId:'r2'});
});
test('room list rejects invalid, duplicate and unknown IDs',()=>{
  const v={status:'ready',unitName:'UBS Teste',rooms:[{id:'r1',nome:'Sala 1'}],roomId:'r9'};
  assert.equal(roomState(v),null);
  assert.equal(roomState({...v,roomId:'r1',rooms:[...v.rooms,...v.rooms]}),null);
  assert.equal(roomState({...v,roomId:'',rooms:[{id:'r1',nome:''}]}),null);
  assert.equal(roomState({...v,roomId:'',rooms:[]})?.roomId,'');
  assert.equal(validStatus('sem_destino'),true);
});
