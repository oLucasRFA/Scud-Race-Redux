# Scud Race Redux

Acompanhamento das entregas • Branch `scud-race-redux` • Base inicial `a938839`

## Última revisão

| Estado | Área | Resultado ou próximo teste |
| --- | --- | --- |
| Implementado | Menu | Quebras fixas nos títulos, confirmação com dois flashes, logo e anel centralizados em conjunto. O reflexo azul do REDUX é aplicado na interface. |
| Implementado | GT Studio | Giro lento ao abrir, pausa pelo botão, espaço ou X no Xbox e quadrado no PlayStation. Rotação manual contínua. Estilos da vitrine de perfis isolados. |
| Em revisão | Pintura | Resumo da escolha e resultado por tempo esgotado conferidos com o Porsche na ROM. Testes automatizados cobrem os quatro modelos. Conferir a chegada por voltas na ROM. |
| Implementado | Áudio | MoveMenu, ConfirmMenu e BackMenu usam o volume da interface e respeitam o modo mudo. Teste no Electron com ROM confirmou um disparo por ação no menu principal e áudio do gabinete em zero. Os três WAV foram verificados no pacote WebView do Android. |
| Pendente | Identidade | Incorporar o reflexo azul ao PNG compartilhado com o README. |
| Em revisão | Multiplayer | Repetir a validação com três e quatro pilotos, inclusive espectador e resultados individuais. Conferir Online e LAN entre duas máquinas. |
| Pendente | Android | Testar em aparelho físico com ROM, toque, áudio e replays. |
| Planejado | Grand Prix | Definir catálogo, regulamento, pontuação e progresso salvo. Novas pistas dependem de colisão e IA. |

O objetivo é abrir o jogo como um título de corrida de console, com o arcade rodando por trás e o Archipelago como uma das formas de jogar. A primeira entrega deve permitir sair da abertura, iniciar uma corrida e voltar ao menu usando apenas o controle. O nome será **Scud Race Redux**. O catálogo deve permitir novos carros e pistas sem invalidar campeonatos salvos, pinturas ou replays antigos. Usar identificadores estáveis para veículos e pistas.

## Abertura e menu implementados

Na primeira execução, **Choose ROM ZIP** abre o seletor de arquivos. Depois da verificação, a cópia local da ROM e a NVRAM do piloto voltam automaticamente nas próximas aberturas. **Change ROM** permite substituir o arquivo ou voltar à cópia anterior. A ROM não faz parte do aplicativo.

O gabinete inicializa por trás dos créditos, que podem ser pulados. A demonstração aparece com a pista já visível. **Press Start** aceita toque, Enter, Espaço ou Start do controle e abre o menu sem gastar créditos. Esc ou Voltar retorna à demonstração. O texto INSERT COIN(S) da ROM fica oculto nessa fase. Após 60 segundos de inatividade no menu principal sem conexão, a demonstração volta automaticamente.

**Single Player** abre as cinco regras da corrida local. **Multi Player** abre a seleção de modos de rede e tela dividida. **Archipelago** abre a conexão de uma sessão separada. **GT Studio** e **Options** abrem a garagem e as configurações. **Replays** abre a biblioteca local. **Ghost Battle** permite desafiar um Time Lap completo ou importar o de outro piloto. Grand Prix continua como prévia e permanece na última etapa do roadmap.

## Perfis locais implementados

Acesse o nome do piloto no canto superior direito do menu principal, pressione P no teclado ou Y no controle, ou use **Options → Driver → Local profiles**. O primeiro perfil, Player 1, conserva as configurações e a garagem da instalação anterior. Crie outros perfis com um nome único e alterne usando Switch (com confirmação). A troca reinicia o gabinete, restaura a ROM salva e carrega as preferências do piloto antes de disponibilizar o menu.

Cada perfil tem pintura ativa e cinco presets por GT, opções de vídeo, áudio, controles, giroscópio, HUD, configurações de corrida, NVRAM própria, contadores de corridas e recordes pessoais. A tela de perfis mostra tentativas, chegadas, vitórias, pódios, voltas, ultrapassagens e tempos oficiais disponíveis. Resultados recentes ficam limitados aos últimos 100 sem apagar recordes pessoais. A demonstração e o multiplayer online não somam aos resultados locais. Resultados incompletos por tempo esgotado contam como tentativa, sem tempo de recorde. Outros modos ainda serão implementados; a API de progresso local permite salvar seu estado por perfil e modo.

Passe por Archipelago no menu para abrir um gabinete separado e conectar ao servidor. Single Player inicia um gabinete local, livre dos bloqueios e checks do Archipelago. Trocar o modo ou perfil encerra uma eventual conexão e exige reconectar manualmente quando necessário. O progresso de Archipelago existente continua separado no sistema de seed/slot do cliente. O arquivo da ROM e o mapa técnico da memória são compartilhados pela instalação. Perfis novos começam vazios; o primeiro preserva a instalação anterior. É possível renomear um perfil e excluir um perfil novo inativo com confirmação. A exclusão do perfil inicial está desabilitada para preservar os dados legados.

O layout de abertura, demonstração e menu é provisório e poderá mudar com as próximas etapas do Redux.

## Single Player: regras de corrida

O novo formulário local oferece Standard (Sprint), Endurance nativo do gabinete e Time Lap (Start na confirmação de câmbio, automatizado). Grand Prix continua sendo a entrada reservada ao futuro campeonato Redux. Escolha o número de jogador de 1 a 8, Secret Cars, sentido e Custom Paint. Desligar Custom Paint desativa as intervenções gráficas sem apagar a garagem; o GT Studio permanece editável. Preferências ficam no perfil ativo. O número e o modo de jogo são aplicados ao EEPROM local por meio dos campos validados no TEST da ROM; o Archipelago e as salas ligadas não recebem essas novas regras. O modo Endurance segue as regras de duração da ROM (a prova Medium exibiu 40 voltas no teste). Comparações do mesmo GT com os números 1 e 8 em um gabinete single mostraram a mesma pintura de fábrica: os números foram configurados no EEPROM, mas as oito variações gráficas distintas ainda não foram validadas. Custom Paint continua disponível independentemente do número. Os recordes de Time Lap são separados dos de Standard, sem creditar vitórias e pódios fictícios. Tempos oficiais de provas com mais de seis voltas ainda precisam de mapeamento.

### Seleção do arcade e pausa

**Start race** insere um crédito e aciona Start. O jogador escolhe circuito, carro e câmbio na ROM. Os campos antigos de seleção direta são ignorados ao carregar um perfil. **Secret cars** permite usar os carros secretos em Super Beginner ou em todas as pistas. Segure Start na seleção de carro. Super Beginner continua no sentido normal.

Durante a seleção ou a prova, use Esc, o botão de menu do jogo ou Voltar no Android. Na pista, Start do controle também pausa. A pausa interrompe os campos da emulação e libera os comandos de direção. **Continue** retoma a sessão. **Options** mantém a pausa até mesmo ao editar os controles sobre a imagem da corrida. **Exit to Menu** abandona a prova e volta ao menu principal. A sessão em rede continua seguindo as regras do lobby.

### Options e Android

Escolha Graphics, Resolution, Sound, Controls ou Driver por toque, com Q e E ou pelos botões superiores do controle. As preferências usam o perfil atual. A troca de piloto fica disponível fora da pausa. O Android inicia em paisagem e permite os dois lados. Se uma janela forçada a retrato for detectada, o jogo local pausa e pede a rotação do aparelho. A ida para segundo plano também pausa a partida local.

F9, o aviso de atalho, a HUD e o botão AP de toque ficam restritos à preparação e à partida do modo Archipelago.

## GT Studio implementado

O GT Studio tem uma tela própria no menu principal. A garagem abre os quatro GTs da ROM sem exigir uma corrida anterior. Ao destacar o GT Studio, o cliente antecipa a leitura dos modelos. O cache local prioriza o carro selecionado. Quando ainda é preciso aguardar, um anel azul e laranja indica a preparação. O modelo gira em torno do ponto médio entre os eixos, com projeção fixa e transição dos reflexos entre ângulos adjacentes. O direcional controla matiz, saturação e brilho. O analógico direito gira o carro. A edição inclui dois canais da carroceria, rodas, acabamento e número. É possível comparar com a pintura original, desfazer e refazer, manter cinco pinturas por veículo e perfil e importar códigos SRP1. O [guia do GT Studio](paint-customization.md) detalha os comandos.

## Abertura e navegação

1. Sobre preto, mostrar em sequência os créditos do jogo original e da SEGA, do port e do Redux. Usar transições curtas, permitir pular e identificar o Redux como projeto de fãs. Conferir nomes e atribuições no [NOTICE do port](https://github.com/oLucasRFA/scudrace-plus-web/blob/8c0e87b9e846fc14cb1e6c2f6568bdc50120c925/NOTICE) antes da arte final.
2. Preparar o motor enquanto os créditos aparecem. Na primeira execução, pedir a ROM antes da demonstração. Nas seguintes, recuperar a cópia local. Se ela estiver ausente ou inválida, oferecer nova seleção. Se o motor falhar, exibir o erro e permitir tentar de novo.
3. Rodar o attract mode real em loop com **Press Start**. Consumir o comando até a soltura do botão. Abrir o menu sem inserir crédito, iniciar corrida, gravar replay ou gerar checks.
4. Proposta para inatividade no menu principal: voltar à demonstração após 60 segundos e recuperar a opção anterior no próximo Start. Suspender o temporizador em submenus, importações, salas e sessões conectadas.

Usar os menus de Daytona USA de Dreamcast, PS3 e Xbox 360 como referência de ritmo e legibilidade. Criar arte e ícones próprios para Scud Race. O fundo do menu será um papel de parede estático. Usar provisoriamente a imagem enviada com os quatro GTs, escurecida e com uma camada laranja independente. Preservar a imagem original. A prévia experimenta a lista de nove modos à direita para manter o carro azul e laranja visível à esquerda. Usar faixas em gradiente azul e laranja no topo e no rodapé.

A opção em foco ganha destaque de cor e um ícone. Sua descrição curta surge do título, desce suavemente e ganha opacidade em cerca de 180 ms. Reservar espaço para duas linhas sem deslocar as outras opções. Ao navegar rapidamente, cancelar a animação anterior. Oferecer movimento reduzido.

O rodapé acompanha a última entrada intencional. Teclado usa setas, Enter e Esc. Controle usa direcional, confirmar e voltar com os símbolos do mapeamento ativo. Ignorar deriva analógica. No Android, oferecer alvos de toque e retorno visível. Em telas baixas, rolar a lista mantendo o foco, a descrição e o rodapé visíveis.

## Menu principal

| Opção | Ícone sugerido | Texto ao selecionar |
|---|---|---|
| Single Player | Capacete | Choose the rules and start the arcade. |
| Grand Prix | Taça | Choose a championship and race for the title. |
| Multi Player | Dois carros | Race online, over a local network or in split screen. |
| Replays | Filme | Watch your races or import a friend's replay. |
| Ghost Battle | Carro em contorno | Chase a Time Lap ghost and beat its time. |
| Archipelago | Ilhas conectadas | Connect to a multiworld and race for checks. |
| GT Studio | Pistola de pintura | Design, save and share your liveries. |
| Options | Engrenagem | Manage your profile, graphics, sound and controls. |
| Exit | Porta | Save your settings and exit the game. |

Sinalizar as opções em desenvolvimento e manter todos os caminhos de configuração no Redux.

## Etapas e critérios de conclusão

| Etapa | Entrega | Como validar |
|---|---|---|
| 1. Abertura e menu | Créditos, ROM, attract mode, Start, navegação, Options por perfil e Exit. Iniciar a corrida pelo Redux. | Abrir com e sem ROM salva, repetir dois ciclos da demonstração, segurar Start, trocar de dispositivo, correr e voltar ao mesmo item. |
| 2. Single Player e GT Studio | Corrida local, seleção do arcade, pausa e garagem implementadas. A verificação das oito variações originais continua pendente. | Testar as pinturas de fábrica por número de jogador, carregar os cinco espaços por GT e conferir a corrida. |
| 3. Archipelago | Conexão, preparação de corrida, progressão e retorno ao menu. | Testar com um slot restrito, desconectar, reconectar e confirmar que uma corrida livre não altera o progresso. |
| 4. Replays | Gravação automática, biblioteca, reprodução, importação, exportação e exclusão implementadas. | Reabrir o aplicativo e reproduzir uma prova completa. Importar em outra instalação compatível e comparar voltas, tempo e resultado. |
| 5. Ghost Battle | Seleção e importação de Time Lap, fantasma 3D, parciais e revanche implementados. | Comparar o fantasma ao replay de origem em pontos conhecidos e na chegada. Verificar que ele não interfere em posição, física ou checks. |
| 6a. Split Screen | Layouts para 2–4 pilotos, múltiplos monitores, GT Studio individual, pausa sincronizada e resultados por perfil. Dois controles físicos e dois monitores validados no Windows. | Validar uma sessão prolongada com quatro controles físicos e medir a estabilidade do áudio e dos quadros no Windows e no Android. |
| 6b. Online e LAN | Lobby privado e LAN no desktop implementados. | Validar uma corrida completa entre dois aparelhos. Teste com celular adiado. |
| 7. Grand Prix | Planejado após a expansão do catálogo de pistas. Inclui campeonatos, calendários próprios, pontuação e classificação. | Completar dois calendários sem misturar progresso e retomar uma etapa sem duplicar pontos. |

### Corrida, perfil e pintura

- **Single Player** oferece Standard, Endurance e Time Lap. **Grand Prix** tem entrada própria no menu principal.
- Reaproveitar **Secret Cars** em todas as pistas e **Reverse Tracks**. A base atual mantém Super Beginner no sentido normal. Mostrar a limitação até verificar a compatibilidade com a ROM.
- Separar o nome do perfil, o número de jogador de 1 a 8 que determina a pintura original e o slot do Archipelago. Validar como a ROM seleciona essas pinturas e se a troca exige reiniciar o arcade.
- **Custom Paint** desligado recupera a pintura do jogador sem apagar seu desenho. Ligado aplica a pintura ativa do GT escolhido. Manter as cores primária e secundária, rodas, acabamento, número, cinco pinturas por GT e código compartilhável. Verificar a correspondência entre miniatura, modelo 3D e corrida. Avaliar carros secretos separadamente.
- **Options** reúne perfis, gráficos, resolução, áudio, controles e giroscópio. Acessibilidade e gerenciamento de armazenamento ficam para etapas futuras.
- **Archipelago** reutiliza os controles de preparação de corrida e mantém conexão e desbloqueios próprios. Separar o progresso por sala, equipe e slot. Nenhuma corrida local ou do Grand Prix gera checks. Nenhuma corrida de Archipelago altera a campanha, pontos ou recordes locais. Um desbloqueio ou bloqueio em um modo não afeta o outro. Testar a troca de modo com o mesmo perfil e o retorno após desconexão.

### Multiplayer Online

**Multi Player → Online** abre o lobby de salas privadas para dois a oito pilotos. Escolha o nome de piloto e use **Create Private Room** para receber solicitações ou **Join** para entrar por convite ou código. O anfitrião controla a admissão e as regras da prova. O painel reúne os lugares no grid, o estado de prontidão, os convites e o chat. Em telas compactas, use as abas **Room** e **Chat**. Voltar da entrada online retorna à seleção de modos.

O diretório público permanece desativado. O teste opcional `tools/test-redux-online.js` usa Playwright com os arquivos Android servidos em localhost e dados simulados. A validação com dois aparelhos conectados continua pendente.

### Local Network no desktop

Em **Multi Player → Local Network**, escolha **Create LAN Room**. No segundo PC, abra o mesmo modo e escolha a sala em **Nearby Rooms** ou digite o código. O anfitrião aprova a solicitação. Com todos prontos, use **Start Game**. A sala usa o grid, o chat e as regras do lobby Online.

O anfitrião aceita uma sala por máquina. A descoberta envia consultas UDP na sub-rede e a conexão usa WebSocket direto na porta 47832 TCP. Ambos os protocolos usam a porta 47832 no anfitrião. A descoberta e a entrada por código exigem que o broadcast IPv4 alcance o anfitrião. Use a mesma rede privada de confiança, sem isolamento de clientes Wi-Fi. O tráfego local não é criptografado. Nenhum servidor externo é necessário para entrar ou jogar. A versão Android ainda não possui a integração de rede local.

Para validar, execute `node tools/test-lan.js` no diretório client. Com os arquivos Android atualizados servidos em localhost na porta 47814, Playwright e Chromium instalados, execute `node tools/test-lan-room.js`. O teste usa a implementação de rede desktop em dois contextos e bloqueia requisições HTTP externas. Para testar também a comunicação entre dois gabinetes com o motor ativo, acrescente o caminho do arquivo ZIP da sua ROM ao comando.

### Perfis locais e tela dividida

Cada perfil possui garagem, cinco pinturas por GT, estatísticas, configurações, recordes pessoais e progresso próprios. Trocar de perfil deve restaurar tudo antes da próxima corrida. Validar com dois perfis que usam o mesmo carro com pinturas diferentes, inclusive após fechar o jogo. A progressão local pode evoluir independentemente do Archipelago. O GT Studio continua livre.

**Multi Player → Split Screen** aceita de dois a quatro participantes. Cada controle entra com Start. Um teclado também pode entrar com Enter. P1 define a divisão vertical ou horizontal para dois, o destaque de qualquer piloto ou a grade com Live TV para três, ou a grade igual para quatro. Live TV alterna as câmeras dos três participantes. No desktop, a opção de uma janela por piloto aparece quando há monitores estendidos suficientes.

Cada participante confirma um perfil exclusivo ou convidado, configura Use GT Studio e pode editar as quatro pinturas na própria área. Voltar cancela a preparação de todos. Todos em Ready iniciam gabinetes ligados localmente em sincronia, com áudio de P1. Durante a corrida, o Start de qualquer controle ou Esc pausa todos os gabinetes. O menu oferece retomar ou confirmar a saída do grupo. Segurar Back ou Esc encerra a sessão. Gravação de replays simultâneos e remapeamento individual de controles ficam pendentes.

Testes locais com ROM e controles simulados chegaram à corrida com dois, três e quatro gabinetes. No Windows, uma corrida com dois controles físicos e dois monitores estendidos confirmou imagem independente e áudio de P1, com uma breve queda de quadros no início. Testes com controles simulados confirmaram a pausa compartilhada em duas janelas e com quatro pilotos. Uma corrida no Super Beginner com dois perfis e tempo extra de teste confirmou seis voltas, vitória e melhor tempo para a Ferrari. O Porsche registrou cinco voltas e uma tentativa sem chegada. Os dois históricos permaneceram separados após recarregar. A validação de quatro controles físicos e os testes prolongados de desempenho no Windows e no Android continuam pendentes.

Os gabinetes locais agora trocam dados por memória compartilhada. A preparação de gráficos e do próximo gabinete se sobrepõe ao carregamento da ROM, mantendo uma descompactação por vez. Para quatro pilotos em máquinas com até 12 processadores lógicos, o motor limita a criação simultânea de cenas. No teste de 30 segundos em 1080p com quatro controles simulados, cada tela ficou entre 56,7 e 56,8 FPS em média, com cerca de 3,8 GB de memória e duas interrupções curtas de áudio. A pausa e a retomada permaneceram sincronizadas.

Para repetir a validação, sirva os arquivos Android atualizados em localhost na porta 47811 e execute `node tools/test-split-rom.js CAMINHO_DO_ZIP 2 --results` em `client` com Playwright e Chromium. O teste usa perfis descartáveis, controles simulados e tempo extra no contador regressivo. A ROM calcula as voltas, os tempos e a classificação. O teste de navegador acelera a simulação e desenha apenas parte dos quadros, por isso não mede FPS.

### Grand Prix

Fica para a última etapa, após a expansão do catálogo de pistas. **Main Menu → Grand Prix** abrirá uma seleção de campeonatos. Cada GP terá identificador estável e calendário próprio. Ao começar um GP, vincular o progresso ao perfil, ao campeonato e à versão do calendário. Adicionar pistas no futuro deve preservar os resultados dos GPs em andamento.

Escolher um carro uma única vez para todo o campeonato. Mostrar o calendário e o carro antes da primeira largada. O calendário inicial segue os [nomes de pista do cliente](../client/src/overlay/ap-data.js).

1. Super Beginner
2. Beginner (Day)
3. Beginner (Night)
4. Medium
5. Expert

Ao terminar cada prova, apresentar posição e pontos da etapa, atualizar a classificação geral e mostrar o próximo circuito. Após a última prova de cada GP, exibir a classificação final, o campeão e os resultados por etapa. Proposta: salvar automaticamente após cada prova no perfil ativo, registrando a etapa uma única vez.

Provar com a ROM se é possível acompanhar os mesmos adversários e obter a ordem de chegada completa nas cinco provas. A classificação precisa de identidades persistentes. Uma posição de largada ou um modelo de carro por si só não identifica um piloto. Definir a regra para ausências e abandonos antes de fechar a tabela de pontos.

### Replays e fantasmas

A [biblioteca de replays](replays.md) usa arquivos `.srr`. A gravação acompanha os campos da simulação do [motor](https://github.com/oLucasRFA/scudrace-plus-web/blob/8c0e87b9e846fc14cb1e6c2f6568bdc50120c925/engine-host.js). A reprodução começa em um gabinete isolado e verifica pontos de sincronização. Corridas em rede guardam as respostas dos outros gabinetes para permitir a reprodução offline.

- O Windows portátil salva em **Scud Race Replays** ao lado do executável. No Android o jogador escolhe a pasta pelo seletor do sistema.
- A biblioteca permite filtrar, assistir, pausar, avançar, voltar, reiniciar, importar, exportar e excluir com confirmação. Demonstrações e reproduções não geram arquivos.
- O visor mantém o gabinete ativo durante a navegação. Permite passos de 1 ou 5 quadros nos dois sentidos, repetição ao segurar, troca de câmera, câmera livre e ocultação dos controles.
- A indicação de chegada, tempo esgotado ou abandono separa as provas incompletas. A versão do formato, a revisão do motor e os dados da corrida são verificados antes da reprodução.
- **Ghost Battle** aceita Time Lap local concluído com tempos oficiais consistentes. **New Time Lap** inicia uma prova para gravar o primeiro fantasma. **Import .srr** aceita uma gravação compatível de outro piloto.
- A largada reproduz a seleção do gabinete original. Pista, sentido, regras, carro, câmbio e número de voltas coincidem. Vence o menor tempo total. O painel mostra uma estimativa da diferença na mesma volta e a parcial ao cruzar a linha. A tela de resultado compara cada volta pelo relógio do arcade e permite revanche.
- O fantasma é desenhado apenas na cena 3D, sem colisão, posição na classificação, gravação de outra corrida, progresso de perfil ou checks. Arquivos novos incluem a trajetória. Um gabinete temporário verifica os arquivos antigos e prepara a trajetória antes da largada. A última trajetória preparada fica disponível na sessão enquanto houver espaço.

### Testes técnicos antecipados

Logo após a primeira corrida pelo menu novo, investigar em paralelo ao planejamento dos modos:

1. Como iniciar e encerrar cada modo e selecionar pinturas 1 a 8 na revisão atual do motor.
2. Se a reprodução permanece sincronizada ao mudar FPS e resolução. Medir também o espaço ocupado por minuto e o custo de gravar.
3. Se a rede atual permite LAN sem serviços externos e se duas vistas independentes podem compartilhar uma simulação. Medir memória, tempo por quadro, áudio e latência dos controles antes de prometer quantidade de jogadores ou suporte móvel em tela dividida.

## Decisões para a próxima conversa

- Grand Prix: quantos pilotos pontuam, qual o critério de desempate e o que acontece quando o tempo acaba?
- Endurance usa inicialmente a regra nativa do arcade. Avaliar uma duração personalizada em etapa futura.
- Split Screen deve oferecer ajuste de resolução por janela e replays individuais?

A base inicial permanece WebAssembly e WebGPU. Avaliar uma versão nativa separadamente se os testes identificarem uma limitação concreta. Cada implementação deve ter seu próprio commit, atualizar o guia e ser testada com a ROM antes da validação. Referências: [arquitetura](architecture.md), [guia do jogador](playing.md), [GT Studio](paint-customization.md) e [mapeamento de memória](memory-mapping.md).
