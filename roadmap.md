# Etapa 5 — instalação limpa

## Chamada órfã na Triagem
- [x] Retirar somente a chamada excluída da Maria Eulina, com justificativa auditada e preservação das fichas.
- [x] Impedir vínculo com outro atendimento e sincronizar fila na exclusão de agendamentos.
- [x] Validar testes e compilação; conferir ausência da chamada na Triagem autenticada sem alterar dados clínicos.
- [ ] Exercitar a proteção automática com uma exclusão: aguarda agendamento de teste autorizado; não excluir atendimento real para validar.

## Exibição do SOAP nos históricos
- [x] Corrigir consulta, expansão, visualização e impressão sem alterar salvamento nem permissões.
- [x] Validar regressões do histórico e compilação; não publicar.
- [ ] Conferir os históricos na conta profissional: sessão autorizada redirecionou ao login, impedindo a validação autenticada.

## Prontuário leve e fechamento seguro
- [x] Corrigir fechamento sem descartar alterações silenciosamente e testar falha/repetição de salvamento.
- [x] Reduzir efeitos gráficos e redesenho inicial mantendo configurações clínicas e isolamento.
- [x] Validar testes isolados e compilação; não publicar nem usar registros reais.
- [ ] Validar X/retomada na tela autenticada: sessão restaurada redirecionou para login, sem acesso ao prontuário.

- [x] Capturar apenas metadados da estrutura atual e identificar dependências de implantação.
- [x] Preparar pacote separado, sem dados clínicos, usuários, segredos ou configurações de Oriximiná.
- [x] Incluir barreira contra aplicação em ambiente existente e verificações de integridade.
- [x] Documentar provisionamento, catálogos oficiais e homologação pendente em ambiente isolado.
- [x] Validar sintaxe, testes e arquivo compactado sem publicar nem modificar o banco atual.
- [ ] Homologar restauração e fluxos reais: bloqueado pela ausência de novo ambiente isolado autorizado; revisar funções, marca inicial, integrações e catálogos oficiais no destino antes de liberar instalador.
- [ ] Localizar Vagas na Agenda — correções da revisão feitas; falta teste no navegador com login Recepção e Master (aguarda credenciais de teste)

## Praticidade operacional dos ciclos
- [x] Escolha prévia de horário/sala no lote, sucesso parcial e preservação de datas históricas.
- [x] Atalho após finalização e encaixe autorizado no Prontuário, mantendo bloqueios e conflito do paciente.
- [x] Ações diretas de falta/remarcação e encaminhamento pós-alta com especialidade e carência.
- [x] Testes direcionados e conferência do modal isolado no navegador; não publicar.
- [ ] Conferência de ponta a ponta na conta profissional: sessão autorizada retornou ao login; não realizar gravações em pacientes reais para testar.
