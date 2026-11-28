import { memo } from 'react';
import type { ChamadaPaciente } from '@/lib/painelChamadas';
import './painelHistoricoChamadas.css';

type Props = {
  atual: ChamadaPaciente | null;
  historico: readonly ChamadaPaciente[];
  mostrarVideo: boolean;
};

/** Presentation only. The existing queue is the sole source of history/order. */
export const PainelHistoricoChamadas = memo(function PainelHistoricoChamadas({
  atual, historico, mostrarVideo,
}: Props) {
  const chamadas = (mostrarVideo && atual ? [atual, ...historico] : historico).slice(0, 4);
  const chamadaPrincipalNaTela = !mostrarVideo && !!atual;
  return (
    <aside className="painel-historico" aria-label="Últimas chamadas">
      <h2 className="painel-historico__titulo">Últimas chamadas</h2>
      {chamadas.length === 0 ? (
        <p className="painel-historico__vazio">{chamadaPrincipalNaTela ? 'Nenhuma chamada anterior.' : 'Aguardando chamadas...'}</p>
      ) : (
        <ul className="painel-historico__lista">
          {chamadas.map((c, index) => (
            <li key={c.id} className={index === 0 ? 'painel-historico__card painel-historico__card--recente' : 'painel-historico__card'}>
              {index === 0 && (
                <p className="painel-historico__destaque">
                  {chamadaPrincipalNaTela ? 'Anterior mais recente' : 'Mais recente'}
                </p>
              )}
              <p className="painel-historico__nome">{c.pacienteNome}</p>
              <p className="painel-historico__destino">{c.local}</p>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
});
