export function escolherVozPainel(vozes: SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  const pt = vozes.filter(v => /^pt(?:[-_]|$)/i.test(v.lang));
  const br = pt.filter(v => /^pt[-_]BR$/i.test(v.lang));
  return br.find(v => /natural|neural|online/i.test(v.name))
    || br.find(v => /google/i.test(v.name))
    || br.find(v => v.default)
    || br[0]
    || pt.find(v => v.default)
    || pt[0];
}

// Chrome can initially expose an empty list and populate it asynchronously.
export function carregarVozPainel(synth: SpeechSynthesis, signal: AbortSignal): Promise<SpeechSynthesisVoice | undefined> {
  return new Promise((resolve, reject) => {
    const abort = () => { cleanup(); reject(new DOMException('Áudio cancelado', 'AbortError')); };
    const changed = () => {
      const voice = escolherVozPainel(synth.getVoices());
      if (voice) { cleanup(); resolve(voice); }
    };
    const timer = setTimeout(() => { cleanup(); resolve(escolherVozPainel(synth.getVoices())); }, 1200);
    function cleanup() {
      clearTimeout(timer);
      synth.removeEventListener('voiceschanged', changed);
      signal.removeEventListener('abort', abort);
    }
    synth.addEventListener('voiceschanged', changed);
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { abort(); return; }
    changed();
  });
}

/** Only phrasing. Never changes the destination stored in the call or the queue. */
export function instrucaoDestinoPainel(local: string): { prefixo: string; destino: string } {
  let destino = local.trim().replace(/\s+/g, ' ');
  // Explicit contractions already in a configurable destination must not be duplicated.
  const explicit = /^(ao|aos|à|às)\s+(.+)$/i.exec(destino);
  if (explicit) return { prefixo: 'Dirija-se ' + explicit[1].toLocaleLowerCase('pt-BR'), destino: explicit[2] };
  // An explicit article also determines gender/number without guessing the room name.
  const article = /^(o|a|os|as)\s+(.+)$/i.exec(destino);
  if (article) {
    const contractions: Record<string,string> = { o: 'ao', a: 'à', os: 'aos', as: 'às' };
    return { prefixo: 'Dirija-se ' + contractions[article[1].toLocaleLowerCase('pt-BR')], destino: article[2] };
  }
  // Match the first complete word, not a fragment of an arbitrary room name.
  const first = destino.toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/^[a-z]+/)?.[0] || '';
  const feminine = ['triagem','sala','recepcao','enfermaria','farmacia','enfermagem','avaliacao','coleta','vacina','vacinacao','observacao','fisioterapia','fonoaudiologia','psicologia','nutricao','odontologia','regulacao','secretaria','unidade'];
  const masculine = ['consultorio','guiche','laboratorio','setor','posto','balcao','ambulatorio','centro','atendimento','acolhimento','gabinete','raio','servico'];
  if (feminine.includes(first)) return { prefixo: 'Dirija-se à', destino };
  if (masculine.includes(first)) return { prefixo: 'Dirija-se ao', destino };
  if (['salas','recepcoes','enfermarias'].includes(first)) return { prefixo: 'Dirija-se às', destino };
  if (['consultorios','guiches','laboratorios','setores'].includes(first)) return { prefixo: 'Dirija-se aos', destino };
  // Keep custom labels and acronyms intact; avoid assigning unknown grammatical gender.
  return { prefixo: 'Dirija-se ao local indicado:', destino };
}

export function textoChamadaPainel(nome: string, local: string): string {
  const { prefixo, destino } = instrucaoDestinoPainel(local);
  const spokenDestination = destino === destino.toLocaleUpperCase('pt-BR') ? destino.toLocaleLowerCase('pt-BR') : destino;
  const spokenName = nome.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
  return `${spokenName}, ${prefixo.toLocaleLowerCase('pt-BR')} ${spokenDestination}.`;
}
