# Chamadas PEC — piloto 0.2.0

Extensão original Manifest V3 para Chrome/Edge. Não altera código, banco, API, sessão ou credenciais do PEC. A ação é adicionada somente à lista selecionada pelo operador e apenas quando existe uma coluna de nome inequívoca.

## Instalação e vínculo

1. A instituição deve autorizar a integração. Validar a versão do PEC em ambiente de teste com nomes fictícios.
2. Carregar a pasta `extensions/pec-chamadas` como extensão não compactada em `chrome://extensions` (ou `edge://extensions`), habilitando o modo desenvolvedor. Não disponibilizar em massa antes da homologação.
3. No domínio HTTPS do sistema de agendamento, acessar `/integracao-pec` e entrar com uma conta institucional ativa, vinculada a uma unidade e com permissão de execução em agenda, fila ou atendimento.
4. Autorizar e copiar o código temporário. Abrir a extensão nesta aba e vincular com o código. A extensão lista automaticamente as salas ativas da unidade e permite escolher ou trocar o destino mediante confirmação. A sala cadastrada no perfil é sugerida quando ativa.
5. Abrir o PEC normalmente, com as próprias credenciais. Na tela da lista de atendimentos, abrir a extensão e selecionar “Ativar nesta lista do PEC”. Conceder acesso exclusivamente ao domínio correspondente.
6. Quando o nome for identificado em coluna Paciente, Nome do paciente, Cidadão ou Nome do cidadão, o botão Chamar na TV aparece na célula. Confira o nome antes de confirmar.
7. Mantenha a aba de integração aberta. Desconecte e desative ao sair do posto ou trocar de usuário, sala ou unidade. O vínculo expira após oito horas e é perdido ao fechar/recarregar a tela ou reiniciar o navegador.

## Contrato e proteção

- A extensão não usa acesso global obrigatório, não captura cookies, senhas, CPF, CNS ou prontuário; não importa nem guarda a lista. O nome do paciente escolhido trafega apenas em memória, para a aba configurada do próprio sistema.
- O vínculo fica na memória da sessão da extensão e do aplicativo. O código não é credencial PEC. A conta e a sala ativa são verificadas novamente no servidor pelo aplicativo antes do envio; a unidade vem exclusivamente da sessão institucional, não do PEC.
- O envio reutiliza `solicitarChamada`, sem criar fila paralela, tabela ou migration. As mensagens do painel existentes continuam efêmeras. O resultado “recebida” indica recebimento e não comprova áudio efetivamente ouvido; “recebida_sem_audio” e “nao_confirmada” têm significado distinto.
- A integração não comprova que as duas sessões pertencem à mesma pessoa. O operador deve verificar a conta institucional e encerrar o vínculo ao trocar de usuário. Não é login único (SSO). A seleção usa exclusivamente os IDs de salas da unidade institucional retornados pela sessão autorizada; uma sala inativada bloqueia novas chamadas até uma nova seleção. Não há escolha de outra unidade na extensão.
- O reconhecimento genérico é deliberadamente conservador: se a coluna for ambígua, contiver dados combinados ou o leiaute não for suportado, nenhum botão é oferecido. Não há seletores homologados para a instalação real ainda.
- O transporte de chamadas preexistente utiliza Broadcast por unidade; antes de produção, auditar as políticas Realtime e a autorização de TV/assinatura/publicação. O vínculo não substitui autorização de canal no servidor.

## Validação

`node --test extensions/pec-chamadas/protocol.test.mjs`

Checklist de homologação: lista PEC real, paginação e filtros, troca de profissional, unidade e sala, duas chamadas simultâneas, TV desconectada, TV sem áudio, fila cheia, recarga, sessão revogada, permissão removida, extensão desconectada, teclado/leitor de tela e confirmação de que nenhuma solicitação foi feita às APIs do PEC. Não utilizar dados reais na homologação.

