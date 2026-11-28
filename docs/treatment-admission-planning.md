# Planejamento de admissões — metodologia e homologação

- A janela de admissões é a seleção de 7/15/30/60/90 dias do módulo. A grade futura é ampliável até 365 dias para esta análise, separada do simulador individual já existente.
- Padrão institucional editável: Fisioterapia 12 sessões; demais profissões 6. Frequências semanal, mensal e manual e dias de preferência são parâmetros de cenário, não prescrição. A avaliação inicial separada é incluída por padrão.
- A simulação começa por uma vaga de avaliação (se selecionada), busca o início do ciclo dentro da janela escolhida e consome as sessões completas em datas distintas, no mesmo turno, preferindo o mesmo horário. Pode pular dias sem encaixe, com tolerância de 14 dias além da duração nominal. Cada vaga é descontada apenas na grade virtual.
- A consulta do ciclo usa o profissional e a unidade selecionados, estados ativos existentes, todas as sessões mínimas necessárias, e concilia o vínculo com o agendamento carregado por id, paciente, profissional, unidade e data. A consulta não altera nada no banco.
- Pendências com data protegem vagas. Estoque sem cobertura é descontado como orçamento virtual, não como compromisso real por data; divergência, sobreposição de unidade conhecida, conflito, cota incerta ou horizonte incompleto tornam o cenário condicional. A recomendação fica não confirmada mesmo quando há propostas para orientar a revisão.
- O resultado é um cenário viável encontrado por busca cronológica, não uma prova de teto máximo. Limite de 200 propostas por profissional e 365 dias; não promete novas grades, altas ou liberação por previsão de término.
- A impressão usa o mesmo resultado, com cabeçalho/rodapé institucional. Modelo gerencial por profissional, operacional e completo. O mapa tradicional permanece intacto. Nomes só são buscados mediante opção explícita, perfil autorizado, permissões de pacientes e tratamento e filtros de IDs/unidade; relatórios gerenciais e operacionais nunca recebem nomes.
- Não há migration, alteração de RLS, agendamento automático, gravação de ciclo, mudança na fila ou bloqueio de recepção.

## Homologação a realizar
- Rodar Vitest e TypeScript e conferir CI.
- Testar cenário vazio, lotado, grade com 1/2 dias semanais, sábado, bloqueio parcial e integral, cotas externas, 30/60/90 dias, sessões datadas e sem data, paciente com múltiplos ciclos, concorrência e atualização do snapshot.
- Conferir permissões reais do Lovable Cloud por perfil; não imprimir dados nominais de pacientes reais para teste. Conferir PDF A4 multipágina, identidade institucional e totais em navegador.
- O consolidado em lote usa até 40 vínculos de profissionais no filtro, frequência predominante dos ciclos ativos ou cenário inicial explicitado, sem identificação de pacientes. Não soma resultados condicionais nem grades compartilhadas do mesmo profissional. A verificação de conflitos fora do escopo consultado e a homologação em todos os perfis continuam pendentes.

- Auditoria somente leitura das políticas reais: RLS está habilitado nas quatro tabelas consultadas; as políticas de leitura de staff existentes são amplas (is_staff_member). Os filtros por unidade/profissional e a autorização de interface são preservados, não equivalem a isolamento no servidor. Não alterar RLS sem aprovação específica. Homologar acesso nominal por perfil antes de uso institucional.
- O relatório operacional e completo incluem consolidação diária por turno, total e saldo virtual, além de todos os horários. Datas fora da grade carregada não são interpretadas como zero.

## Refinamento — fase 1
- Modo otimizado compara todas as combinações disponíveis de igual frequência semanal (até 20), combinações mistas e os turnos da melhor estratégia, utilizando cópias independentes da mesma grade protegida. A busca é heurística; não altera prescrições, não soma alternativas nem promete o máximo matemático. Modo fixo mantém somente os dias selecionados. Cada novo ciclo registra seus dias efetivos de preferência e todas as sessões.
- Frequência inicial sugerida pelo histórico de ciclos ativos do profissional/unidade; empate ou dias insuficientes exigem conferência. Na ausência de histórico, o cenário inicial é explicitado. Projeção individual solicita automaticamente a ampliação necessária (até 365 dias), preservando o simulador antigo. A análise consolidada também solicita o horizonte necessário ao iniciar; após o carregamento, o usuário confirma a execução novamente. Mantém o limite existente de 40 vínculos.
- A busca repetida utiliza aritmética de data ISO em UTC ao meio-dia para evitar reformatação regional a cada tentativa. A grade continua sendo calculada uma única vez por profissional, com as regras oficiais de bloqueio e capacidade.
