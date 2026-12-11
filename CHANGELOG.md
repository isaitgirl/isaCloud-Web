# Changelog do isaCloud Web

Mudanças exclusivas do fork isaCloud do Converse, na ordem em que foram
publicadas em <https://chat.isacloud.cc>.

A versão segue o formato `v15-<build>`. O build começa em **0** no primeiro
commit do fork (`3ecd1c1bc`) e aumenta de **1 em 1 a cada publicação**. A
release atual fica registrada em [RELEASE-ISACLOUD.md](RELEASE-ISACLOUD.md).

## v15-62 — 2026-12-11 (`c786b4d46`)

- `feat(isacloud)`: lista de conversas com faixa de tipo, não lidas à direita e filtro de
  arquivadas. O selo de tipo virou uma faixa de 5px na linha — rosa no canal, azul no grupo e
  cinza no 1:1 — e o contador de não lidas foi para a coluna da direita, junto do botão de
  arquivar; o badge de sala fica cinza quando há só mensagem sem menção. Linha arquivada mostra
  sempre a ação de arquivar, e o chip “Arquivadas” lista essas conversas, com confirmação antes
  de desarquivar. Canais usam `#` no avatar; o badge redondo de não lidas é compartilhado com as
  linhas de contato, cujo menu segue a cor da seção; os contatos pendentes ganham uma explicação
  sob o título; e a gutter do scrollbar fica reservada para a coluna da direita não pular entre
  os filtros.
- `fix(omemo)`: `WhisperMessage` legado rotulado como prekey volta a ser descriptografado. O app
  iOS mantém `prekey="true"` depois de a sessão estar estabelecida, mas os bytes são de uma
  `WhisperMessage` (versão 3 seguida de `0x0a`, o campo `ratchetKey`); o parser reconhece esse
  formato e ignora o rótulo, em vez de tratá-lo como `PreKeyWhisperMessage` e falhar. O corpo
  continua autenticado e protegido pelo mesmo MAC.
- `test`: spec novo de OMEMO legado (10, em `omemo-views`) e specs de `recent-list`,
  `roomslist` e `rosterview` para a faixa, a coluna de não lidas e o chip de arquivadas.
  Suíte reduzida **856/856** (o avatar de canal, flaky, estourou o tempo e passou ao
  reexecutar), headless **115/115**, `types:check`, lint e format.

## v15-61 — 2026-12-10 (`6dbac1964`)

- `feat(isacloud)`: não-lidas a partir do MAM. Cada conversa guarda um watermark de leitura
  (`last_displayed_id`/`last_displayed_at`); as mensagens arquivadas mais novas que ele
  contam como não-lidas, inclusive as que chegaram enquanto o web estava fora e voltaram
  pelo histórico. A primeira execução adota a conversa em vez de contar todo o histórico, e
  a contagem é recalculada (idempotente), separando 1:1 de grupo/canal (geral x menção).
  Plugin headless `converse-mam-unread` (`mam_unread`, desligado por padrão).
- `feat(isacloud)`: XEP-0490 (Message Displayed Synchronization). O plugin `converse-mds`
  busca o nó PEP `urn:xmpp:mds:displayed:0` no bind/reconexão, publica o último `stanza-id`
  exibido e aplica as notificações dos outros recursos da conta; leitura em outro
  dispositivo avança o watermark e não conta no web. O handler PEP é re-registrado depois
  de uma reconexão. `mds_enabled` ligado na página do isaCloud.
- `fix(chat)`: reconexão sem resume reatribui as presenças dos contatos e dos chatboxes
  depois do `clearPresences` — os modelos destruídos faziam o próximo presence salvar sem
  storage e lançar `A "url" property or function must be specified`.
- `fix(chat)`: marcador `displayed` de outro recurso passa a ser gravado em
  `marker_displayed` (chave computada) e o parser preenche `attrs.marker` no chat e no
  OMEMO:2.
- `test`: specs novos de MDS (10), watermark (9), presença na reconexão e marcador;
  relevantes 90 headless + 73 main. Suíte reduzida **846/847** (a falha é a externa/flaky
  já conhecida, avatar/Imgur), headless **115/115**, `types:check`, lint e format.

## v15-60 — 2026-12-09 (`2ee5ac7fe`)

- `fix(emoji)`: `is_only_emojis` passa a ser calculado sobre o texto visível — remove o
  fallback XEP-0461 e a citação `>` e usa `plaintext` quando existe —, então respostas com
  um único emoji também são marcadas. O envio 1:1 passou a usar o `body` (o `original_text`
  não era preenchido); o recebimento recalcula a flag em `beforeMessageCreated`, depois da
  descriptografia do OMEMO. A detecção ganhou `MODERN_EMOJI_REGEX` por propriedades Unicode
  (emoji posteriores ao Twemoji 12.1.6, bandeiras, ZWJ, tons de pele, keycaps e tag
  sequences). No CSS, 1 emoji usa `3.2em` (`chat-msg__text--single-emoji`) e 2–3 continuam
  em `1.6em`.
- `test`: spec novo de `isOnlyEmojis`/`getVisibleText` e cobertura web de envio, recebimento,
  citação e emoji recente; corrigido o seletor `.message:last-child`, que selecionava a
  primeira mensagem e mascarava o envio 1:1. Suíte reduzida **845/847** (as duas falhas são
  externas: rede/redirect do Imgur e um avatar flaky que passou ao reexecutar), suíte headless
  **835** (os 2 erros assíncronos de OMEMO em `ping/tests/visibility.js` já ocorrem na base),
  `types:check`, lint e format.

## v15-59 — 2026-12-09 (`4c82ff83c`)

- `fix(muc)`: o avatar do canal ia sem compressão — o teste era
  `isImageWithAlphaChannel ? … : compressImage(…)` sem chamar a função, sempre verdadeiro.
  A foto inteira ia em base64 no vCard da sala; o Chrome parte uma mensagem WebSocket de
  ~100 KiB em vários frames, e o `mod_websocket` do Prosody fecha com 1003 (“Continuation
  frames are not supported”). Avatar de canal e de perfil passam por
  `AVATAR_COMPRESSION_OPTIONS` (256 px, ≤ 40 KB, base64 < 64 KiB); PNG com transparência
  continua PNG e só é reduzido, e o `image_type` do vCard segue a imagem final.
- `fix(connection)`: a stanza que derrubou a conexão ficava na fila do XEP-0198 (no
  `sessionStorage` da aba) e era reenviada a cada retomada — loop que o F5 não resolvia.
  Cópias com mais de 60 KiB não são guardadas para reenvio: a entrada fica vazia, para os
  acks continuarem alinhados, e é descartada depois do reconcile na retomada e na falha
  (também `<failed/>` sem `h`). Filas já salvas são podadas na inicialização
  (`sm_queue_pruned` com `reason: 'oversized'`), e a poda de cópias sem namespace passou a
  substituir em vez de remover.
- `fix(chat)`: rascunho longo rola dentro do compositor, sem passar da borda do formulário.
- `test`: specs de compressão, avatar de canal e de perfil e da fila do SM (com testes
  negativos); suíte reduzida **846 + 115** (a falha restante, “will render images from their
  URLs”, já falha antes desta release), `types:check` e lint. Ponta a ponta no Prosody local:
  vCard de 150 KB cai uma vez com 1003 e não entra em loop; foto de 1,9 MB vira 27 KB.

## v15-58 — 2026-12-08 (`9b48d46c2`)

- `feat(isacloud)`: arquivar conversa na lista de Conversas. Ícone à direita da linha (1:1,
  grupo e canal) tira a conversa dos recentes, marca como lida e desafixa; a linha fica sem
  menu de ações, e o pin e o “Remover da lista” vão para o menu do cabeçalho. A conversa volta
  com mensagem da outra pessoa (1:1) ou menção (grupo/canal), inclusive pelo histórico trazido
  pelo MAM no boot; a menção é lida das `references` XEP-0372 ou do nick no corpo. O estado
  fica no chatbox (`archived`/`archived_at`, `src/web/shared/chat/archive.js`), com a marca
  d’água na última mensagem conhecida e o não-lido zerado como sinal ao vivo. Arquivar também
  fecha a conversa da área aberta, como o Esc do compositor.
- `feat(isacloud)`: a visão de Contatos mostra “Arquivado” (ícone e cinza médio) sob o nome em
  contatos, não salvos, pedidos, “Notes to self”, grupos e canais, e “Desarquivar” nos menus.
- `fix(isacloud)`: `&:hover &__x` no SCSS aninhado compilava para um descendente que nunca
  casava; as regras da hora e do novo ícone foram reescritas.
- `test`: specs de arquivar na lista, nos contatos e nas salas; suíte reduzida **837 + 110**,
  `types:check`, lint e format; visual conferido em claro e escuro.

## v15-57 — 2026-12-08 (`d378a688e`)

- `feat(isacloud)`: uma aba ativa por vez. Duas abas logadas dividem o IndexedDB, mas cada
  uma guarda as sessões OMEMO em memória; a que gravava por último deixava a outra cifrando
  com chaves já usadas, e as mensagens não abriam em lugar nenhum (Gajim “could not be
  decrypted”, iOS com aviso genérico, Android em silêncio). Plugin
  `isacloud-single-tab` (`isacloud_single_tab: true` na página): Web Lock por origem
  segurado enquanto a página vive, conferido no gancho `attachSession` antes de qualquer
  carga. A segunda aba espera 2 s e mostra “O isaCloud está aberto em outra aba” com “Usar
  nesta aba”; o clique avisa a ativa por `BroadcastChannel`, ela recarrega (salvando no
  `pagehide`) e cai no mesmo aviso. Aba congelada que não responde perde a trava em 8 s.
- `fix(roster)`: presença criada antes de o `Presences.fetch` terminar era tirada da coleção
  pelo `set()` do fetch e ficava sem storage; todo save lançava “A 'url' property or function
  must be specified”. `onStatusInitialized` e `setPresence` esperam `presences.initialized`.
- `test`: 8 specs do plugin (Web Locks reais, troca cooperativa, roubo da trava de aba
  congelada, login barrado e liberado) e 1 da presença (falha sem a correção). Suíte
  reduzida 815 + 110, headless 820, lint e `types:check`; troca de aba conferida com OMEMO
  no Prosody local nos dois sentidos.

## v15-56 — 2026-12-08 (`21b52b411`)

- `chore(upstream)`: merge do `upstream/master` até `c8591e999e` (48 commits desde
  `89d5b484f4`). Modais viram `<dialog>` nativo (eventos `converse:modal:*`,
  `data-converse-dismiss`, fecham no clique fora); menus e o seletor de reações viram
  popover nativo (`AnchoredPopover`); modal do participante com botões de copiar;
  `MUC.onCreated()` e correções de MUC; erro do próprio servidor no ping conta como
  resposta; descoberta XEP-0156 em `fetchConnectionMethods`.
- `chore(isacloud)`: o fork reaplicado sobre a base nova: `is_new_room` antes do
  `onCreated()`; diagnóstico do ping e `#wrapTransport()` na descoberta; no `DropdownBase`,
  fechar ao escolher item, Esc pelo `document` (o compositor cancela o fechamento nativo) e
  o limite de altura do menu da mensagem; menu do agendamento acima do relógio, alinhado à
  direita; `dialog.modal[open]` no lugar de `.modal.show` no app de chat; largura do
  visualizador de imagem pelo padding real do modal; plugins do fork nos eventos novos.
- `test`: suíte reduzida 807 + 110, headless 819, lint e `types:check`.

## v15-55 — 2026-12-07 (`f52ec0dd8`)

- `fix(isacloud)`: imagem de servidor que manda `Cross-Origin-Resource-Policy: same-site`
  (como o Bolha) ficava só como link, porque o navegador bloqueia o `<img>` mesmo com
  `Access-Control-Allow-Origin: *`. A diretiva de imagem passou a repetir a carga em modo CORS
  (`crossorigin="anonymous"`, que a política não alcança) antes de cair no link, e guarda por
  URL a tentativa que funcionou para não bloquear de novo a cada re-render.
- `fix(isacloud)`: o menu de ações não fica mais por baixo da mensagem seguinte. O rail de
  ações é um stacking context (`transform` + `opacity`), o que prendia o menu a ele; com o menu
  aberto o rail vai para `z-index: 1050` e segue visível e clicável, voltando ao normal ao
  fechar.
- `test`: retry em CORS da imagem, a tentativa que funcionou sobrevivendo ao re-render e a
  queda para o link; z-index do rail com o menu aberto e fechado (o teste falha sem a
  correção). `message-images.js` entrou na suíte reduzida. Suíte reduzida: 809 + 110 testes e
  `types:check`.

## v15-54 — 2026-12-07 (`ae2579942`)

- `fix(isacloud)`: fim do loop de reconexão no Firefox depois do bind. A cópia que o
  XEP-0198 guarda para reenvio passa a ser feita com `Builder.serialize`, que preserva os
  `xmlns` (o `XMLSerializer` do Firefox os descartava), e filas já salvas sem namespace são
  podadas na inicialização em vez de derrubarem a stream de novo. Sessões que caem nos
  primeiros 10 s entram no backoff normal (3 s, 6 s, …), e trocar de conta no mesmo
  `Connection` não herda mais a fila anterior.
- `feat(isacloud)`: o diagnóstico passou a registrar o frame de controle do servidor
  (`stream_frame`, com `kind` e `condition`), a duração da sessão (`session_ended`), o
  estado do XEP-0198 no `ctx` (`sm_enabled`, `sm_resumed`, `sm_unacked`,
  `sm_pending_resend`) e a poda de fila corrompida (`sm_queue_pruned`). `BINDREQUIRED`,
  `CONNTIMEOUT` e `ATTACHFAIL` aparecem com nome no relatório.
- `test`: 799 testes na suíte reduzida do main e 110 no headless; Firefox real
  (Playwright) para o reenvio do IQ de carbons e a fila legada; `types:check`, lint e
  formatação.

## v15-53 — 2026-12-04 (`753312222`)

- `fix(isacloud)`: figurinha sem balão voltou a dimensionar ao conteúdo
  (`width: auto`/`max-width: calc(100% - 28px)`), em vez de ocupar a linha inteira. O
  rail de ações (menu, responder, reagir) volta a ficar ao lado da figurinha — à
  direita nas recebidas e à esquerda nas enviadas — sem ser cortado na borda; a
  figurinha enviada passa a ficar à direita, como as demais mensagens.
- `fix(isacloud)`: o avatar das mensagens próprias ficou no topo, alinhado ao nick
  (`align-self: flex-start` e `display: flex` no botão, que antes era inline e media
  16 px). O heading próprio passou a ser um flex alinhado ao fim, porque o
  `text-align: end` não movia o botão do nick em todos os motores; nome, badges e
  cadeado ficam à direita, junto do avatar.
- `test`: geometria da figurinha recebida/enviada no claro, escuro e 375 px; topo do
  avatar = topo do nick e nick junto à borda direita. Suíte reduzida 763 + 96 e
  `types:check`.

## v15-52 — 2026-12-04 (`dedcdaf9f`)

- `feat(replies)`: citação dentro do balão. Resposta com a original carregada mostra remetente,
  texto e barra no card, no tom um pouco mais escuro do balão (rosa nas enviadas, cinza nas
  recebidas), e o clique continua levando à original. Sem vínculo (ID sem original carregada,
  ou corpo começando com `>`), o card vira citação simples com um **i** no canto, que avisa
  “Esta citação não está ligada à mensagem original”; o `>` não se repete no corpo exibido.
  A busca/cópia/CLI continuam usando `getMessageText()`/`stripReplyFallback`.
- `feat(chat)`: o menu de ações (círculo com caret) entrou no rail, como primeiro item acima de
  responder/reagir, liberando o canto do balão para o **i** da citação. O recuo de 28 px que o
  texto reservava para o menu saiu. Mensagens seguidas da mesma pessoa ganharam mais espaço
  (8 px de margem + 2 px das linhas), enviadas e recebidas.
- `fix(omemo)`: mensagem recebida em claro numa conversa OMEMO ganhou cadeado riscado em cinza
  no cabeçalho e não pinta mais a linha de salmão nos temas isaCloud.
- `feat(search)`: o chip de nomes voltou a se chamar **Contatos** (par Contatos/Mensagens),
  mesmo cobrindo também grupos e canais dos bookmarks.
- `feat(isacloud)`: **Alt+Shift+C** foca o compositor da conversa ativa (mesmo com
  `auto_focus` desligado); **Alt+Shift+L** alterna Contatos ↔ Conversas; **Esc** com foco no
  painel de contatos/grupos/canais volta para as recentes, mesmo com conversa aberta.
  Configurações → Sobre ganhou **Ver atalhos do teclado** antes de Aparência, abrindo a modal
  com os atalhos registrados e os de sistema (Esc/Enter/Shift+Enter), em pt-BR. Os atalhos
  globais passaram a ser tratados na fase de captura e com `stopPropagation`, o que faz
  Option+Shift+C/L funcionarem no Safari.
- `test`: 762 testes na suíte reduzida do main e 96 no headless; 39 de atalhos sob WebKit;
  `types:check`, lint e formatação.

## v15-51 — 2026-12-03 (`033455e45`)

- `feat(search)`: a busca por nome passa a incluir **grupos e canais dos bookmarks**, mesmo
  quando eles não estão na lista de recentes. A deduplicação é por JID e uma sala já aberta
  mantém o avatar do MUC; uma sala que só existe como bookmark usa iniciais. O clique abre
  `view: 'room'` com o nome, entra na sala e a traz para recentes. O chip **Contatos** virou
  **Conversas**, porque agora cobre pessoas e salas; a busca vazia também lista os bookmarks.
- `fix(search)`: o teclado não sai mais da busca pelos chips. Os dois chips são tab stops
  normais; **Tab** percorre campo → Conversas → Mensagens → resultados → campo e **Shift+Tab**
  faz o inverso. A lista de resultados virou um tab stop único, com ↑/↓ e Enter, e o chip/lista
  focados têm anel visível.
- `test`: 748 testes na suíte reduzida do main e 96 no headless, com casos de bookmarks
  (`Café dos Atores`), dedupe com sala recente, fallback de iniciais, abertura como sala,
  query vazia e o ciclo completo de Tab/Shift+Tab.

## v15-50 — 2026-12-03 (`6c6629230`)

- `feat(chat)`: o compositor recebe o foco quando a conversa é aberta por ação da pessoa,
  esperando a view e o editor rico ficarem prontos. Aberturas automáticas (mensagem recebida,
  notificação, restauração) não roubam mais o foco; `auto_focus: false` continua valendo. O
  caminho cobre modal de nova conversa, grupo/canal (com o formulário da sala, não o do painel
  de participantes), “Mensagem” no perfil Social e restauração de janela minimizada.
- `feat(search)`: navegação por teclado nos chips de escopo da busca. **Tab** vai do campo para
  o chip ativo, **←/→** alternam Contatos/Mensagens mantendo o foco no chip, **Enter/Espaço**
  devolvem ao campo e **Shift+Tab** volta. O botão de limpar saiu da ordem de tabulação; Esc
  continua fechando/limpando a busca.
- `feat(chat)`: com a tela vazia do balão IM e a lateral em **Contatos**, **ESC** volta para
  **Conversas**. O primeiro Esc continua apenas fechando a conversa.
- `test`: foco em abertura por modal/MUC, `auto_focus: false`, resultado de busca de mensagens
  sem foco, Tab/←/→/Enter/Shift+Tab na busca e retorno de Contatos para Conversas na tela
  vazia. Suíte reduzida: 743 + 96 e `types:check`.

## v15-49 — 2026-12-03 (`ad0407b1a`)

- `feat(chat)`: mensagens em balões, como nos apps mobile, nos temas isaCloud. O balão cobre
  só o texto (o avatar fica fora), enviadas usam rosa claro e recebidas cinza claro, com
  variantes no tema escuro; horário `HH:MM` dentro do balão, menu na parte superior direita,
  atalhos de responder/reagir ao lado do balão e alinhamento das enviadas à direita com o
  avatar próprio. Mensagens da mesma pessoa mantêm 2 px entre si e trocam de remetente com
  mais espaço; o hover azul da linha saiu.
- `feat(settings)`: escolha entre tema **Automático**, **Claro** e **Escuro** em
  Configurações → Sobre. `api.theme.mode` guarda a preferência no `localStorage`, e o root e o
  fundo reagem a `themeModeChanged` sem recarregar. `converse-isacloud-appearance` novo.
- `feat(isacloud)`: busca global em Conversas. **Contatos** (roster + conversas 1:1 recentes)
  aparecem inline; **Mensagens** pesquisa o histórico local de 1:1, grupos e canais, com
  todas as palavras, ignorando caixa e acentos, até 30 resultados, preview de duas linhas,
  termos em negrito e salto para a mensagem. Os resultados de mensagens também são inline,
  no mesmo corpo rolável dos contatos. `Ctrl/Cmd+K` foca a busca, inclusive a partir de
  Contatos; setas/Enter/Esc navegam.
- `fix(messages)`: `stripReplyFallback` ganhou a opção `keep_if_unresolved`. A busca do Web e
  do daemon descarta a citação mesmo quando a mensagem original não está mais no cache, sem
  torná-la texto pesquisável.
- `test`: 740 testes na suíte reduzida do main e 96 no headless, mais 12 da busca do daemon.
  Cobertura nova para balões, tema, busca de contatos/mensagens, cache local sem MAM,
  fallback de citação, OMEMO, teclado e salto para a mensagem.

## v15-48 — 2026-12-02 (`a9907ca4c`)

- `feat(notifications)`: contador de mensagens não lidas no título da aba, como `(3) isaCloud`.
  O total é somado entre as conversas com `num_unread`, restaurado quando as conversas vêm do
  cache e zerado ao ler ou ao sair; `show_tab_notifications` desliga o recurso junto com o
  favicon e o badge do app.
- `fix(isacloud)`: a página do isaCloud voltou a usar a descoberta de métodos de conexão
  (XEP-0156). Contas de outros domínios conectam pelo servidor da própria conta, em vez de
  mandar as credenciais para o `isacloud.im` e receber `no-auth-mech`; os endpoints fixos do
  `isacloud.im` continuam como fallback quando o domínio não anuncia métodos.
- `test`: 4 specs do título da aba (mensagem em conversa escondida, leitura, formatação e
  contagem restaurada do cache) na suíte reduzida.

## v15-47 — 2026-11-29 (`b342a6b3b`)

- `feat(isacloud)`: mensagem agendada no Web, pelo protocolo `urn:isacloud:schedule:0` do
  `mod_isacloud_schedule` (já em produção). Plugin headless novo `converse-isacloud-schedule`:
  descoberta da feature e do formulário (`max-delay`/`max-pending`), `api.schedule.create/get/
  cancel` com `api.sendIQ`, texto guardado por conta no IndexedDB e eco tratado no hook
  `parseMessage` (carbon e MAM, inclusive a cópia OMEMO que o próprio aparelho não decifra).
  Plugin de UI `converse-isacloud-schedule-views`: relógio ao lado do enviar, menu ancorado
  (5/30/60 min e data/hora), faixa acima do compositor e lista com cancelar, em pt-BR.
- `fix(isacloud)`: o envelope do agendamento passa a preservar o que os plugins acrescentam à
  stanza com `cnode`. O `stx` re-serializava o template da mensagem e descartava o
  `<encrypted>`/`<store>`/`<encryption>` do OMEMO, então os outros aparelhos recebiam só o
  `<body>` de fallback; agora o IQ interpola o elemento construído (`Stanza.unsafeXML`).
- `test`: 18 specs do headless (descoberta, IQs, erros, lista, cancelar, carbon, MAM sem
  duplicar, eco OMEMO ilegível, outro aparelho e a regressão do `cnode`) e 6 do plugin de UI.

## v15-46 — 2026-11-27 (`67433d778`)

- `feat(muc)`: menu da lista de participantes unificado ao menu do grupo/canal. “Convidar
  alguém”, “Mostrar/ocultar filtro” e “Ocultar participantes” agora ficam no cabeçalho da
  conversa; a lista perde o dropdown próprio e o X vira uma seta de recolher
  (`fa-angle-double-right`). O filtro de participantes abre por padrão, inclusive em salas
  com menos de cinco participantes (`always_visible` no `converse-list-filter`).
- `refactor(filters)`: o filtro por status (chat state) saiu das listas de contatos e de
  participantes. Restam a busca por nome/JID e, nos contatos, o filtro por grupo. Filtros
  salvos com `type: 'state'` migram para `items`; o select, o CSS e as i18n que só serviam
  ao status foram removidos, e os specs de roster/ocupantes foram atualizados.
- `test`: a suíte reduzida cobre o filtro aberto por padrão e o menu unificado.

## v15-45 — 2026-11-27 (`b6c4dcfeb`)

- `feat(isacloud)`: grupos e canais criados pelo modal vão para o serviço MUC do domínio da
  conta (`isacloud.im` → `conference.isacloud.cc`, `voz.social.br` →
  `canais.voz.social.br`, `xmpp.social.br` → `canais.xmpp.social.br`); os demais domínios
  mantêm o primeiro serviço descoberto. O `getDefaultMUCService` ganhou o gancho
  `getDefaultMUCService` e só trata como configurado o `muc_domain` vindo do
  `converse.initialize`: o valor que a descoberta grava em `api.settings.muc_domain` não
  atropela mais o mapa. Plugin `converse-isacloud-muc-service` com o mapa
  `isacloud_muc_service_by_domain` (`deep_merge`). Specs de unidade e do modal de canal.
- `fix(omemo)`: grupo privado recém-criado abre com OMEMO ativo mesmo quando o disco#info
  chega depois da sala; o padrão só é aplicado se o usuário ainda não escolheu.
- `feat(recent-list)`: sala criada por este cliente fica na lista de conversas mesmo sem
  mensagem. O status 201 da presença grava `is_new_room`, que dispensa a regra de esconder
  sala com MAM vazio só nesse caso; bookmark/autojoin continuam iguais.
- `fix(i18n)`: “Invite someone” estava `#, fuzzy` no `.po` e caía no inglês; agora é
  “Convidar alguém”.
- `feat(isacloud)`: `shareable_link_url` deixa de ser fixo em `chat.isacloud.cc`. O
  `isacloud/init.js` preenche com a origem da página quando ela não define um valor, então
  um host alternativo (`acesso.isacloud.com.br`) gera e reconhece os próprios links de
  convite. Um valor explícito na página continua valendo, e `""` segue desligando os links.
- `fix(build)`: o `init.js` entra no `?v=` do build (`isacloud/build.sh` e
  `deploy-custom.sh`), então uma mudança no bootstrap não fica presa no cache do navegador.
- `test`: o spec do modal de canal, o de i18n, o de OMEMO e o do recente entraram na suíte
  reduzida.

## v15-44 — 2026-11-26 (`3b7502b0c`)

- `chore(upstream)`: merge do `upstream/master` até `718feadc1e`. A UI foi reestruturada em
  `src/web/` (plugins, apps, shared e templates saíram de `src/`), entrou o modo offline do
  Converse 15 (UI utilizável sem conexão, sessão lembrada e mensagens escritas offline
  enviadas ao reconectar) e os tipos passaram a ser um `.d.ts` por pacote. O detalhe do
  upstream está em `CHANGES.md`.
- `fix(isacloud)`: adaptação do fork ao modo offline — strings pt-BR novas, marcador de
  mensagem não enviada em linha própria no celular, linha do changelog quando a sessão vem do
  cache e o spinner da lista de canais.
- `fix(composer)`: o texto digitado antes de o editor Lexical terminar de carregar não é mais
  apagado no `attach`, e o placeholder some assim que há texto; o chunk do editor passa a ser
  baixado quando o navegador fica ocioso.
- `fix(bookmarks)`: a sala aberta pelo bookmark não é mais criada com `hidden`. O bookmark
  criado em `enteredNewRoom` chega depois de a sala aparecer, e o `hidden` escondia a sala que
  o usuário acabou de abrir.
- `test`: spec novo em `bookmarks.js` (sala vinda do bookmark continua visível) e em
  `message-form.js` (texto preservado antes do `attach`); os dois entraram na suíte reduzida.

## v15-43 — 2026-11-25 (`a3113d27a`)

- `fix(connection)`: uma queda curta do servidor (o restart do Prosody para a 13.0.8, de
  ~1 s) não leva mais o web para o BOSH. Uma tentativa de WebSocket que falha reporta
  CONNFAIL duas vezes no Strophe (`error` e depois `close` 1006), e cada relato contava
  como uma falha: a primeira tentativa já trocava de transporte. A falha agora é contada
  uma vez por tentativa (`#attempt_failed`, zerado em CONNECTING e ao conectar), então a
  queda curta repete o WebSocket e retoma a sessão.
- `fix(connection)`: quando o BOSH entra no lugar de um WebSocket que funcionava nesta
  página, o cliente abre um WebSocket de teste a cada 5 min; se abrir, encerra o BOSH e
  reconecta pelo WebSocket. Se a volta falhar, a espera dobra até 1 h. A queda de um BOSH
  substituto (inclusive o `terminate` de sessão esquecida depois de um freeze) tenta o
  WebSocket primeiro. No BOSH o Strophe não usa Stream Management, por isso ficar nele
  significava login novo a cada freeze. Diagnóstico: `transport_probe` e
  `transport_return`.
- `test`: 7 specs em `reconnection.js`; `reconnection.js` e `diagnostics.js` entraram na
  suíte reduzida do fork.

## v15-42 — 2026-11-25 (`f1583d46e`)

- `fix(composer)`: Shift+Enter volta a quebrar a linha num compositor que ainda não
  tinha sido digitado. A seleção inicial é um *element point* na raiz, onde o Lexical
  descarta um `LineBreakNode` sozinho: sobrava só o `<br>` que dá altura ao parágrafo
  vazio, o modelo continuava vazio e o texto seguia na primeira linha (no Safari, o
  caminho nativo de `beforeinput` também não colocava a quebra no modelo). O editor
  compartilhado passou a tratar `KEY_ENTER_COMMAND` em `COMMAND_PRIORITY_HIGH`, antes
  do rich-text, e ancora a primeira quebra com um espaço invisível — removido pelo
  `trim` no envio. Vale para 1:1, grupos e Social.
- `test`: dois specs de teclado real (`userEvent`) em `message-form.js`, com o composer
  vazio e no meio do texto; o arquivo e o `compose-rich.js` do Social entraram na suíte
  reduzida do fork, com 667 + 36 testes e `types:check`.

## v15-41 — 2026-11-24 (`895b1ef78`)

- `feat(isacloud)`: ao criar uma vídeo conferência, o link de anfitrião também é
  enviado para o próprio bare JID, na conversa “Notas para si mesmo”, pelo fluxo
  normal de `sendMessage` (chega aos outros dispositivos). A nota é marcada como
  não lida com `num_unread` e `first_unread_id`, então o badge aparece e a conversa
  entra nos recentes mesmo quando só existia em Contatos; não abre nem desmarca a
  conversa por conta própria. Se a nota falhar, a conferência continua e o aviso
  antigo aponta para a caixa de mensagem.
- `feat(modal)`: o toast ganhou `action` (rótulo + handler), `placement: "composer"`
  e `appearance: "light"`. O aviso da conferência usa a ação **Ver** para abrir a
  conversa, fica logo acima do composer medindo o topo real do formulário visível,
  alinhado à borda esquerda do cartão da conversa, com fundo cinza claro, texto
  escuro e “Ver” rosa.
- `fix(modal)`: o corpo do toast deixou de usar `w-100`; o container ganhou respiro
  à direita e o toast recorta o arredondamento, para a ação não escapar da borda.
  `converse-toasts` usa `z-index: 1060`, acima do cartão da conversa.
- `fix(i18n)`: strings pt-BR do link de anfitrião, do “Ver” e da nota.
- `test`: specs de `host-link` (nota enviada, não lida, badge/recentes, conversa só
  em Contatos, conversa já existente e fallback), de ação/posicionamento/aparência
  do toast; ambos entram na suíte reduzida do fork, com 642 + 36 testes e
  `types:check`.

## v15-40 — 2026-11-24 (`7de34fb8a`)

- `fix(chat)`: o menu de ações da mensagem fecha ao clicar fora mesmo quando o alvo
  interrompe o evento — os botões de emoji e de anexos do compositor fazem
  `stopPropagation`, e o listener no `document` passou a rodar na fase de captura, em
  `pointerdown` e `click`. Escolher um item também fecha. Em canais com muitas ações e
  pouco espaço (mensagem própria com 5 itens num composer alto), o menu escolhe o lado com
  mais espaço e limita a altura ao `.chat-content__messages`, rolando internamente em vez
  de cobrir o composer; o Popper `fixed` usa `altBoundary` para enxergar a lista como
  boundary.
- `feat(chat)`: visualizador de imagem com a largura do diálogo adaptada ao tamanho
  intrínseco da imagem (até `92vw`/1100 px; antes ficava preso aos 500 px do Bootstrap),
  com a imagem centralizada. Um clique alterna entre ajustada e **1:1**; em 1:1 o corpo
  rola nos dois eixos e o botão esquerdo pressionado arrasta a imagem, sem pan no hover.
  No toque, o scroll continua nativo; arrastar não desfaz o zoom por acidente, e o clique
  após um arrasto é suprimido.
- `fix(i18n)`: o menu do clipe de anexos fala pt_BR: “Adicionar anexo”, “Enviar um
  arquivo”, “Enviar uma imagem”, “Compartilhar sua localização” e “Gravar mensagem de
  voz”.
- `test`: specs de `dropdown-position` (1:1 e canal, clique fora no botão de emoji, clique
  no item, menu maior que a área de mensagens), `image-modal` (largura adaptativa, zoom,
  arrasto e ausência de pan no hover) e a tradução do `attachment-menu`; os três entram na
  suíte reduzida do fork (636 + 36 testes) e `types:check`.

## v15-39 — 2026-11-23 (`72b10f4d2`)

- `feat(isacloud)`: “Novidades do isaCloud” na lista de conversas. Plugin novo
  `converse-isacloud-changelog`: o `CHANGELOG-USERS.md` vira `changelog.json` embutido
  (gerado por `scripts/generate-changelog-json.mjs`, conferido no build e na suíte), e um item
  fixo acima das conversas fixadas abre uma view no lugar da conversa, com o lote de releases
  desde a última abertura (primeira execução mostra só a release atual). Estado por conta
  (`u.initStorage`): lido e arquivado por versão; o ícone de arquivar só existe nessa linha e
  não apaga o acesso em Configurações → Sobre. O item aparece só na visão de Conversas com o
  filtro “Todas”. A view não é um `ChatBox`: é um card anexado ao app de Chat, posicionado pelo
  `isa-split` no desktop e ocupando a área do app no celular. Textos pt-BR no plugin, sem
  `.po`; ícone `box-archive` acrescentado ao sprite. Specs de `batch`, estado, linha e view.

## v15-38 — 2026-11-23 (`72f56a4a7`)

- `feat(recent-list)`: conversas podem ser fixadas no topo da lista, até **3** por conta. O
  estado fica em `pinned_order` no chatbox (local, por navegador), então sobrevive a reload e
  reconexão sem sincronizar com o servidor. As fixadas vêm primeiro, na ordem em que foram
  fixadas; os filtros continuam valendo para elas; uma conversa fixada não some por estar sem
  conteúdo exibível. O indicador é um alfinete à direita da linha, sem seção “Fixadas”.
- `feat(recent-list)`: o mesmo “Fixar no topo”/“Desafixar do topo” aparece no menu do cabeçalho
  da conversa (1:1, grupo, canal e “Notas para si mesmo”), e os dois lugares compartilham o
  mesmo estado e limite.
- `fix(roomslist)`: a lista de Contatos não oferece mais um segundo pin por bookmark. No
  isaCloud e no custom `mdq`, `allow_room_pinning: false` esconde a ação e ignora bookmarks já
  fixados, deixando a fixação só na lista de Conversas.
- `fix(dropdown)`: item de menu indisponível fica cinza, com opacidade reduzida e sem executar
  a ação, para o limite de 3 ficar visível.
- `test`: 23 specs do recent-list (pin pela lista e pelo cabeçalho, ordem, limite, filtros,
  persistência e alfinete) e spec do roomslist sem pin; suíte reduzida com 598 + 36 testes e
  `types:check`.

## v15-37 — 2026-11-23 (`970eda5a9`)

- `fix(chat)`: resposta que cita uma URL não some mais. O Gajim cita o **link do upload**
  quando responde a foto, vídeo ou arquivo; os offsets de mídia (`media_urls`) e de menções
  eram contados no corpo inteiro, incluindo a citação, e o renderizador os aplicava no texto
  já sem a citação — o intervalo da URL invadia o texto visível e o template de mídia engolia
  o resto da mensagem. Agora o modelo expõe `getReplyFallbackOffset()` e o corpo da mensagem
  renderiza com esse deslocamento; `addReplyFallback` desloca `media_urls` junto com
  `references`, e um intervalo que passe do texto é ignorado em vez de substituir o resto.
  O mesmo deslocamento corrige menções em respostas.
- `test`: specs com o stanza real do canal Blambers (resposta do Gajim a um vídeo, URL com
  `%20`, `end=132`) e com resposta que tem URL no próprio texto; suíte reduzida com 588 + 36
  testes e `types:check`.

## v15-36 — 2026-11-23 (`e2f50d6e4`)

- `feat(isacloud)`: respostas XEP-0461 compatíveis com o iOS e o Android. Com OMEMO antigo
  (o único que os dois apps falam), o `<reply>` e o `<fallback>` passam a ir **em claro**,
  como irmãos do `<encrypted>`, com o range calculado no corpo antes de cifrar — antes o
  telefone recebia a resposta sem referência nenhuma. A leitura do `<reply>` em claro já
  funcionava e ganhou teste de regressão.
- `feat(isacloud)`: leitura do marcador antigo `<isacloud-quote>`, com o fallback sintetizado
  a partir do bloco `>` do corpo (do `plaintext` quando a mensagem é cifrada). Sem isso, as
  respostas antigas do Android apareciam com cartão **e** citação dupla.
- `feat(isacloud)`: o Web volta a mandar `<isacloud-quote>` nas respostas a foto, GIF e
  figurinha, fora da criptografia, com o mesmo id do `<reply>`, enquanto o Android não lê
  `<reply>` (`SEND_ISACLOUD_QUOTE`; a leitura fica para sempre).
- `feat(isacloud)`: a citação de mídia usa um marcador (“📷 Foto”, “🎞️ GIF”, “🎬 Vídeo”,
  “🎵 Áudio”, figurinha) em vez da URL do upload — no OMEMO, a URL `aesgcm://` levava a chave
  junto. Vale para o corpo citado e para o cartão/preview.
- `feat(isacloud)`: tocar na citação leva à original. Carrega até 200 mensagens do histórico,
  **move a janela da lista virtualizada** (só 100 mensagens existem no DOM) e rola/destaca;
  original ausente, retratada ou longe demais mostra “Mensagem original indisponível”. Antes
  o toque só funcionava com a original já desenhada.
- `fix(chat)`: corrigir uma resposta remonta a citação e o fallback para o texto novo (o iOS e
  o Android desenham a citação a partir do corpo, e a correção substitui o corpo inteiro) e
  não deixa mais a mensagem corrigida em branco. A mensagem a corrigir é resolvida antes dos
  atributos de envio, porque o formulário chama `sendMessage` sem a opção `correcting`.
- `fix(chat)`: o fallback da resposta só é escondido quando a original resolve (XEP-0428 §2.2)
  e quando o range ainda casa com o corpo; cartão e preview contam em pontos de código.
- `test`: plugin `isacloud-replies` com 32 specs (fallback sintetizado, OMEMO antigo e OMEMO
  2, marcador de mídia, correção e pulo); suíte reduzida com 586 + 36 testes e `types:check`.

## v15-35 — 2026-11-22 (`1a574c019`)

- `fix(isacloud)`: encerramento de enquete mais seguro. A original (e todas as cópias) é
  marcada como encerrada, com o tally congelado, **antes** do envio do `<poll-closed>`; se o
  envio falhar, o estado volta. Um crash no meio do envio não reabre a enquete. O cartão da
  original passa a mostrar o resultado congelado mesmo que as reações tenham sido podadas.
- `fix(isacloud)`: o `<poll-closed>` válido é aplicado na original e consumido, sem virar um
  segundo cartão. Fechamentos repetidos são ignorados; de quem entrou depois (sem a
  original) continua como cartão "Resultado final". A mensagem de fechamento enviada por nós
  também é consumida.
- `fix(chat)`: replay de MAM de uma mensagem própria sem `stanza-id`/`origin-id` não duplica
  mais em conversas 1:1 quando o arquivo reescreve o `from`; a dedupe reconhece o nosso
  `msgid` em itens arquivados. Em salas o caso já era coberto.
- `test`: specs de encerramento (ordem do envio, falha, repetição, fechamento inválido e
  original tardia) e de dedupe de replay em chat e sala; suíte reduzida com 538 + 36 testes
  e `types:check`.

## v15-34 — 2026-11-21 (`3e9bcf550`)

- `feat(isacloud)`: vídeo conferência com o Galene (`meet.isacloud.cc`). Botão de câmera na
  barra, logo depois do telefone (1:1); cria a sala pelo meet-api, guarda o `hostURL` no
  `localStorage` por conta/sala, insere o link público no compositor sem enviar e troca o link
  da mensagem pelo `hostURL` ao clicar. O CORS do meet-api ficou no nginx do srv-05.
- `feat(isacloud)`: enquetes compatíveis com o Fluux (`urn:fluux:poll:0`). Cartão no grupo, voto
  por reação XEP-0444 (enviado em claro também em OMEMO), criação pelo clipe e encerramento pelo
  criador com `<poll-closed>`; body de fallback escondido em MUC e opções fora dos chips de
  reação.
- `refactor(isacloud)`: figurinhas saem do clipe; fica só o atalho da barra.
- `test`: specs da conferência, das enquetes e das figurinhas; suíte reduzida com 536 + 31
  testes e `types:check`.

## v15-33 — 2026-11-20 (`35628287a`)

- `fix(login)`: o label do campo de login passa de “XMPP Address” para “Username”; em
  pt_BR fica “Nome de usuário”. A tradução de `Username` já existia no `.po`.

## v15-32 — 2026-11-20 (`ca8f10f96`)

- `feat(isacloud)`: marca por implantação. O fork passa a aceitar `brand_logo_url`,
  `brand_logo_link` e `brand_name` na configuração da página; quando há logo próprio, o
  componente renderiza um `<img>` com o tamanho certo para login, tela sem conversa e
  “Sobre”. As cores continuam num CSS por custom, carregado depois do tema. Sem as
  settings, o isaCloud fica exatamente como antes.
- `fix(chat)`: canal aberto por link `xmpp:...?join` não some mais. O hide do estado
  vazio (`open_last_conversation: false`) roda uma vez por login e poupa os JIDs abertos
  por `openConversation`, então o canal que o link acabou de abrir permanece na tela.
- `test`: marca por implantação e o link de canal; a suíte reduzida passou com 479 + 31
  testes e `types:check`.

## v15-31 — 2026-11-18 (`f0fb80b8a`)

- `fix(connection)`: depois de perder uma conexão que estava funcionando, a primeira
  tentativa de reconexão usa o mesmo transporte. Só a segunda falha consecutiva troca
  entre WebSocket e BOSH. Um 1006 transitório depois de freeze ou troca de rede costuma
  recuperar no mesmo transporte, e trocar para BOSH só para descobrir isso atrasava a volta.
  O diagnóstico registra `transport_retry` quando o mesmo transporte é repetido.
- `fix(server)`: o `/http-bind` do `isacloud.im` passou a devolver CORS para
  `https://chat.isacloud.cc` e a responder `OPTIONS` com 204; o fallback BOSH, que estava
  bloqueado pelo browser desde a mudança para `chat.isacloud.cc`, voltou a funcionar.
- `test`: reconnection e diagnostics cobrem a repetição do mesmo transporte e a troca
  apenas na segunda falha.

## v15-30 — 2026-11-18 (`99ba96013`)

- `feat(isacloud)`: diagnóstico de conexão em Configurações → Sobre e no rodapé da
  tela de login. O relatório reúne os últimos 24 h de eventos técnicos (quedas,
  tentativas de reconexão, fechamento do WebSocket, retomada XEP-0198, pings,
  mudanças de visibilidade/rede e erros de envio), a release, o build, o
  navegador, o sistema e o JID do próprio usuário. Não inclui mensagens, stanzas,
  JIDs de terceiros nem chaves.
- `feat(isacloud)`: store próprio em IndexedDB (`isacloud-diagnostics`), com
  janela de 24 h, teto de 5.000 entradas e fallback em memória; o arquivo pode
  ser baixado mesmo sem conexão.
- `feat(isacloud)`: envio por OMEMO para a conta de relatos, com guardas para
  conexão, suporte a OMEMO e upload. Sem essas condições o arquivo não é enviado
  em claro; o download continua disponível. A conta de destino é configurável
  (`isacloud_diagnostics_report_jid`).
- `feat(isacloud)`: o nome do arquivo passa a ser
  `isacloud-web-<release>-<data>.json` (por exemplo,
  `isacloud-web-v15.29-2026-11-18T14-21-24.json`), com a release no `meta.release`
  e o build/commit no `meta.version`.
- `feat(headless)`: evento `diagnosticEvent` para status/condição da conexão,
  tentativas e atraso da reconexão, decisão de desistir, troca de transporte,
  código/motivo do fechamento do WebSocket, condição do `<failed/>` do XEP-0198,
  timeout/erro de ping e falhas de envio. A instrumentação não grava corpo de
  mensagem nem XML.
- `test`: 9 testes no headless e 26 no plugin de diagnóstico; a suíte reduzida
  passou com 479 + 31 testes e `types:check`.
- Botão de teste que derruba a conexão: fica disponível só em
  `localhost`/`127.0.0.1` e não aparece para quem usa o chat.

## v15-29 — 2026-11-17 (`ffbb56222`)

- `feat(stickers)`: figurinha GIF. A biblioteca guarda o `format` (ausente = PNG) e
  detecta o tipo pelos primeiros bytes; o GIF é guardado e enviado byte a byte,
  como `.gif` e `image/gif`, sem passar pelo canvas.
- `feat(stickers)`: “Salvar figurinha” preserva a animação de um GIF recebido,
  com e sem OMEMO. O caminho sem OMEMO passou a ler a URL do modelo da mensagem,
  em vez de depender só do `<img>` da tela.
- `feat(stickers)`: importação de GIF por arquivo ou por link direto, com prévia,
  limite de 16 MiB e envio imediato como figurinha; o “+” com um GIF abre a
  importação em vez do editor, que achataria a animação.
- `feat(chat)`: figurinha GIF é renderizada como `<img>` nativo no quadrado de
  128 px, animando em loop e abrindo o visualizador no toque; GIFs comuns
  continuam no player `converse-gif`. O caminho OMEMO também trata figurinha sem
  extensão como imagem.

## v15-28 — 2026-11-16 (`65338e64f`)

- `feat(chat)`: “Notas para si mesmo” vira o primeiro item da seção Contatos e abre
  uma conversa normal com o próprio JID; ela só aparece nos recentes depois da
  primeira nota e não tem “Remove from list” (`44115b55c`).
- `feat(chat)`: ESC na caixa de mensagem esconde a conversa sem sair da sala; a
  área da direita mostra o balão, a versão e o aviso de criptografia. A página
  inicial do isaCloud fica nesse estado vazio, e bookmarks/`auto_join_rooms`
  entram escondidos (`346900c0a`).
- `feat(isacloud)`: o login é pedido de novo quando o navegador fecha, por meio
  de um cookie de sessão; histórico, OMEMO e configurações continuam guardados
  (`36b254662`).

## v15-27 — 2026-11-16 (`30b4a1433`)

- `fix(chat)`: mensagens digitadas durante a reconexão ficam na fila e são
  enviadas quando a conversa volta; falhas `not-connected` são reenviadas
  sozinhas após a reconexão, em vez de exigirem um novo clique.
- `fix(chat)`: o erro de falta de conexão vira um aviso discreto (toast) e a
  conversa mostra "Reconectando…" acima do compositor, legível no tema escuro.
  A reconexão é tentada na hora em `online`, `pageshow`, `focus` e ao voltar
  para a aba.
- `fix(isacloud)`: `ping_interval` caiu para 30 s.
- `fix(chat)`: as mensagens de falha de envio, os botões de reenvio e o
  indicador "Enviando…" foram traduzidos para pt_BR. A versão exibida no
  perfil e no rodapé passa a ser `v15-27` (`VERSION_NAME`).

## v15-26 — 2026-11-14 (`b833b9188`)

- `feat(roster)`: a lista de contatos passa a ser totalmente alfabética pelo
  nome exibido, ignorando maiúsculas/minúsculas e acentos; o status de presença
  não reordena mais a lista (PR #18, `2b1d6d93f`).

## v15-25 — 2026-11-14 (`175491517`)

- `feat(isacloud)`: a lista de conversas recentes deixa de mostrar canais cujo
  MAM veio vazio. O canal só é escondido depois que o histórico assenta
  (`mam_initialized`) e não há mensagem exibível; mensagens de sistema, erros e
  retratações não contam como conteúdo. O canal volta quando chega uma mensagem
  (`92de8b396`).

## v15-24 — 2026-11-14 (`dbbb4a68f`)

- `fix(isacloud)`: a conversa para de "pular" durante o carregamento do MAM. A
  lista curta fica colada embaixo e a caminhada automática pausa depois de duas
  páginas sem nada visível, com botão para carregar mensagens anteriores
  (PR #17).

## v15-23 — 2026-11-14 (`7159104ea`)

- `fix(isacloud)`: a janela da lista de mensagens acompanha a mensagem mais nova.
  Reações penduradas não ocupam mais as 101 vagas e a janela segue o fim quando
  não há o que rolar (PR #16).

## v15-22 — 2026-11-13 (`f5bbee33d`)

- `feat(isacloud)`: as próprias mensagens ganham fundo cinza-claro, pela classe
  `chat-msg--self` no tema (PR #15).

## v15-21 — 2026-11-13 (`44e7adf77`)

- `fix(texture)`: linha em branco entre parágrafos preservada nas mensagens
  (PR #14).

## v15-20 — 2026-11-13 (`cd841736d`)

- `fix(muc)`: painel do participante com o cadeado certo em canal, botão
  "Conversa cifrada" em grupo privado e traduções pt_BR (PR #12).
- `feat(muc)`: "Adicionar grupo" cria grupo privado, `membersonly`,
  não anônimo, não público e persistente; "Adicionar canal" mantém o padrão do
  servidor (PR #13).

## v15-19 — 2026-11-13 (`d2152a2d8`)

- `fix(isacloud)`: o resource XMPP passa a ser `isaCloudWeb-<número>` em vez de
  `converse.js-<número>`, com a configuração `resource_prefix` no núcleo
  (PR #11).

## v15-18 — 2026-11-13 (`dcf80196f`)

- `fix(isacloud)`: o aviso de nova versão gira no clique e recarrega em até 2
  segundos, mesmo com o Chrome demorando para limpar o cache (PR #10).

## v15-17 — 2026-11-13 (`305acd4bc`)

- `feat(isacloud)`: aviso de nova versão ao lado da engrenagem. O
  `build.sh` grava a versão no `version.json`, na página e no `?v=` do JS e do
  CSS (PR #9).
- nginx passa a usar `no-cache` em `/dist/`, `no-store` no `version.json` e o
  endereço `/atualizar` com `Clear-Site-Data: "cache"`.

## v15-16 — 2026-11-13 (`156714be8`)

- `fix(i18n)`: menu da mensagem em pt_BR — Responder, Reagir, Citar, Retirar; e
  Moderar no menu do canal (PR #8).

## v15-15 — 2026-11-13 (`52738b6a1`)

- `feat(isacloud)`: figurinhas no formato do iOS (upload e `<sticker/>` vazio),
  com receber, mostrar, biblioteca por navegador, enviar pelo clipe e atalho
  próprio, salvar a recebida e editor (PR #7).

## v15-14 — 2026-11-13 (`163375782`)

- `fix(isacloud)`: os rótulos CANAIS (rosa) e GRUPOS (azul) em Contatos mantêm
  a cor certa ao ganhar a setinha e virar links (PR #6).

## v15-13 — 2026-11-13 (`100c27556`)

- `feat(isacloud)`: conversa flutuante (PR #5) — cartões com sombra, avatares
  redondos, modais modernas, botões rosa, tópico escondido, entradas e saídas
  ocultas, Grupos e Canais separados e recolhíveis, busca de canais em todos os
  servidores de salas, sugestão de menção legível no claro e no escuro; logout
  em tela cheia não reabre mais uma sala sobre o login.

## v15-12 — 2026-11-13 (`0f8efb3bb`)

- Merge da lista única de conversas (PR #3) e do fix de convites repetidos
  (PR #4) na branch `isacloud`. Suíte reduzida: 306 + 28 testes.

## v15-11 — 2026-11-13 (`7fb04800d`)

- `fix(isacloud)`: a coluna de participantes termina arredondada na linha da
  caixa de mensagem, descontando as margens. Só CSS.

## v15-10 — 2026-11-13 (`5cfe09aea`)

- `feat(isacloud)`: participantes de grupos e canais no estilo da lista — coluna
  mais larga (26% do cartão, 260 a 320 px a partir de 1200 px), sem a linha rosa
  de divisão, status no canto do avatar e etiquetas em pílula. Só CSS.

## v15-9 — 2026-11-13 (`ad3fba578`)

- `fix(isacloud)`: ajustes da lista de conversas — lateral mais larga (40% no
  tablet, 1/3 em tela média, 25% entre 300 e 400 px em tela grande), lista mais
  à esquerda, margem direita da conversa, selos de grupo (somente membros e não
  anônima) e canal no canto superior esquerdo.

## v15-8 — 2026-11-13 (`969c38f5f`)

- `feat(isacloud)`: lista única de conversas no estilo do iOS (filtros, selos,
  prévia, não lidas e hora) e contatos sem grupos (`roster_groups: false`, com
  correção no rosterview). Configuração `show_recent_list` (desligada no
  Converse, ligada na página).

## v15-7 — 2026-11-13 (`937b21270`)

- `feat(isacloud)`: a tela de login fica fora dos cartões do visual flutuante
  (PR #2).

## v15-6 — 2026-11-13 (`7ad912a88`)

- `feat(isacloud)`: visual flutuante (PR #1) — lateral e conversa como cartões
  arredondados com sombra, caixa de digitação e avisos arredondados, botão de
  enviar redondo. Só CSS; no celular continua de ponta a ponta.

## v15-5 — 2026-11-12 (`3add91483`)

- `fix(omemo)`: linhas de erro OMEMO gravadas pela versão anterior viram
  contagem do aviso, em vez de sumirem e deixarem o aviso invisível.

## v15-4 — 2026-11-12 (`22aa61682`)

- `feat(omemo)`: mensagens OMEMO sem chave para este navegador viram um aviso só
  por conversa, acima da caixa de digitação, com contagem separada de histórico
  e de recentes e botão "Entendi".
- `fix(omemo)`: ids de prekey tratados como número, tirando dois erros de tipo.

## v15-3 — 2026-11-12 (`0e73c09d5`)

- `fix(omemo)`: mensagens OMEMO sem corpo (chat state, marker, heartbeat) não
  levam mais a marca EME (XEP-0380), evitando o aviso "encrypted with OMEMO:2" no
  Gajim.
- Configuração: storage persistente em IndexedDB, apelido do JID nos canais,
  somente o app Chat, fonte do sistema e `v15-isaCloud` como `VERSION_NAME`.
- Primeira publicação feita pelo `deploy-srv07.sh`.

## v15-2 — 2026-11-12 (`5ee659f3a`)

- `fix(isacloud)`: balão centralizado sobre o formulário de login e rodapé
  "ConverseJS master-fork", com o nome do build.

## v15-1 — 2026-11-12 (`199917324`)

- `fix(isacloud)`: página corrigida com `show_background: false` para o balão do
  topo aparecer; metadados do macOS ficam fora do tarball do build.

## v15-0 — 2026-11-12 (`3ecd1c1bc`)

- Primeira publicação: marca isaCloud (temas claro e escuro, balão, menu e
  rodapé) e build estático para <https://chat.isacloud.cc>.
