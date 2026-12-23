# Scud Race Redux

Direção aprovada para planejamento • Branch `scud-race-redux` • Base inicial `a938839`

O objetivo é abrir o jogo como um título de corrida de console, com o arcade rodando por trás e o Archipelago como uma das formas de jogar. A primeira entrega deve permitir sair da abertura, iniciar uma corrida e voltar ao menu usando apenas o controle. O nome será **Scud Race Redux**. O catálogo deve permitir novos carros e pistas sem invalidar campeonatos salvos, pinturas ou replays antigos. Usar identificadores estáveis para veículos e pistas.

## Primeira etapa implementada

A abertura pode ser pulada. Importe a ROM na primeira execução. No Android, confirme o uso da ROM salva. Durante a demonstração, use Enter, Espaço, Start do controle ou toque em **Press Start** para abrir o menu sem gastar créditos. Esc ou Voltar retorna à demonstração. O texto INSERT COIN(S) da ROM é ocultado na composição da demonstração; o arcade mantém a indicação de crédito ao jogar. Após 60 segundos de inatividade no menu inicial sem conexão, a demonstração volta automaticamente.

Single Player abre o novo formulário de corrida local. Escolha o circuito, veículo, transmissão e regras e pressione Start Race; o cliente confirma a seleção na ROM automaticamente. A opção Arcade selection mantém os seletores originais (use 5 e Enter com os atalhos padrão). Esc durante o jogo abre o menu de pausa. Multi Player abre o lobby online existente. Archipelago, GT Studio e Options dão acesso à conexão, à garagem e às configurações atuais. Grand Prix, Replays e Ghost Battle são prévias. As demais funções descritas abaixo continuam no planejamento.

## Perfis locais implementados

Acesse o nome do piloto no canto superior direito do menu principal, pressione P no teclado ou Y no controle, ou use Profiles em Options. O primeiro perfil, Player 1, conserva as configurações e a garagem da instalação anterior. Crie outros perfis com um nome único e alterne usando Switch (com confirmação). A troca reinicia o gabinete, restaura a ROM salva e carrega as preferências do piloto antes de disponibilizar o menu.

Cada perfil tem pintura ativa e cinco presets por GT, opções de vídeo, áudio, controles, giroscópio, HUD, configurações de corrida, NVRAM própria, contadores de corridas e recordes pessoais. A tela de perfis mostra tentativas, chegadas, vitórias, pódios, voltas, ultrapassagens e tempos oficiais disponíveis. Resultados recentes ficam limitados aos últimos 100 sem apagar recordes pessoais. A demonstração e o multiplayer online não somam aos resultados locais. Resultados incompletos por tempo esgotado contam como tentativa, sem tempo de recorde. Outros modos ainda serão implementados; a API de progresso local permite salvar seu estado por perfil e modo.

Passe por Archipelago no menu para abrir um gabinete separado e conectar ao servidor. Single Player inicia um gabinete local, livre dos bloqueios e checks do Archipelago. Trocar o modo ou perfil encerra uma eventual conexão e exige reconectar manualmente quando necessário. O progresso de Archipelago existente continua separado no sistema de seed/slot do cliente. O arquivo da ROM e o mapa técnico da memória são compartilhados pela instalação. Perfis novos começam vazios; o primeiro preserva a instalação anterior. É possível renomear um perfil e excluir um perfil novo inativo com confirmação. A exclusão do perfil inicial está desabilitada para preservar os dados legados.

O layout de abertura, demonstração e menu é provisório e poderá mudar com as próximas etapas do Redux.

## Single Player: regras de corrida

O novo formulário local oferece Standard (Sprint), Endurance nativo do gabinete e Time Lap (Start na confirmação de câmbio, automatizado). Grand Prix continua sendo a entrada reservada ao futuro campeonato Redux. Escolha o número de jogador de 1 a 8, Secret Cars, sentido e Custom Paint. Desligar Custom Paint desativa as intervenções gráficas sem apagar a garagem; o GT Studio permanece editável. Preferências ficam no perfil ativo. O número e o modo de jogo são aplicados ao EEPROM local por meio dos campos validados no TEST da ROM; o Archipelago e as salas ligadas não recebem essas novas regras. O modo Endurance segue as regras de duração da ROM (a prova Medium exibiu 40 voltas no teste). Comparações do mesmo GT com os números 1 e 8 em um gabinete single mostraram a mesma pintura de fábrica: os números foram configurados no EEPROM, mas as oito variações gráficas distintas ainda não foram validadas. Custom Paint continua disponível independentemente do número. Os recordes de Time Lap são separados dos de Standard, sem creditar vitórias e pódios fictícios. Tempos oficiais de provas com mais de seis voltas ainda precisam de mapeamento.

### Seleção direta implementada

O formulário Redux apresenta os cinco circuitos e os quatro GTs. Os quatro carros secretos aparecem como opções elegíveis em Super Beginner, ou em todos os circuitos quando Secret Cars está ligado. O sentido de Super Beginner permanece normal. O câmbio pode ser automático ou manual. Os identificadores do catálogo são estáveis e independentes da ordem visual.

Start Race reinicia apenas o gabinete local, preservando o save e a ROM, e usa comandos de controle sincronizados aos campos da simulação para inserir crédito, selecionar a pista, carro e câmbio e confirmar a largada. Não sobrescreve curso, modelo, posição ou física em RAM. Antes de devolver os controles, verifica na ROM se as escolhas confirmadas correspondem às do formulário. Em caso de falha ou tempo limite, retorna à preparação com uma mensagem; Arcade selection mantém o fluxo clássico para recuperação. A troca de tela pode levar alguns segundos, pois o gabinete nativo precisa inicializar. O botão Resume do menu de pausa continua disponível. Testes com a ROM confirmaram a largada nos cinco circuitos, quatro GTs e quatro carros secretos, incluindo Medium em Endurance e Beginner (Night) em Time Lap, nos dois sentidos elegíveis e nos dois câmbios. A seleção e a pintura personalizada do McLaren foram testadas também com o bundle WebView Android em navegador. Não substitui o teste em aparelho físico nem uma conclusão de todas as provas.

## GT Studio implementado

O GT Studio tem uma tela própria no menu principal. A garagem abre os quatro GTs da ROM sem exigir uma corrida anterior. O direcional controla matiz, saturação e brilho. O analógico direito gira o carro. A edição inclui dois canais da carroceria, rodas, acabamento e número. É possível comparar com a pintura original, desfazer e refazer, manter cinco pinturas por veículo e perfil e importar códigos SRP1. O [guia do GT Studio](paint-customization.md) detalha os comandos.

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
| Single Player | Capacete | Choose your race settings and hit the track. |
| Grand Prix | Taça | Choose a championship and race for the title. |
| Multi Player | Dois carros | Race online, over a local network or in split screen. |
| Replays | Filme | Watch your races or import a friend's replay. |
| Ghost Battle | Carro em contorno | Chase a Time Lap ghost and beat its time. |
| Archipelago | Ilhas conectadas | Connect to a multiworld and race for checks. |
| GT Studio | Pistola de pintura | Design, save and share your liveries. |
| Options | Engrenagem | Manage your profile, graphics and controls. |
| Exit | Porta | Save your settings and exit the game. |

Durante o desenvolvimento, sinalizar as opções indisponíveis. Manter no protótipo uma forma de abrir o menu atual para testar e recuperar configurações.

## Etapas e critérios de conclusão

| Etapa | Entrega | Como validar |
|---|---|---|
| 1. Abertura e menu | Créditos, ROM, attract mode, Start, navegação, Options básicas e Exit. Ligar Single Player à corrida atual. | Abrir com e sem ROM salva, repetir dois ciclos da demonstração, segurar Start, trocar de dispositivo, correr e voltar ao mesmo item. |
| 2. Single Player e GT Studio | Corrida local, seleção e garagem implementadas. A verificação das oito variações originais continua pendente. | Testar as pinturas de fábrica por número de jogador, carregar os cinco espaços por GT e conferir a corrida. |
| 3. Archipelago | Conexão, preparação de corrida, progressão e retorno ao menu. | Testar com um slot restrito, desconectar, reconectar e confirmar que uma corrida livre não altera o progresso. |
| 4. Replays | Gravação automática, biblioteca, reprodução, importação e exclusão. | Reabrir o aplicativo e reproduzir uma prova completa. Importar em outra instalação compatível e comparar voltas, tempo e resultado. |
| 5. Ghost Battle | Seleção de replays Time Lap elegíveis e adversário visual sem colisão. | Comparar o fantasma ao replay de origem em pontos conhecidos e na chegada. Verificar que ele não interfere em posição, física ou checks. |
| 6. Multi Player | Integrar o online atual, depois experimentar LAN e tela dividida. | Validar a sessão online antes de testar dois aparelhos na mesma rede e dois controles independentes na mesma máquina. |
| 7. Grand Prix | Vários campeonatos, com calendários próprios, pontuação e classificação. | Completar dois calendários sem misturar progresso e retomar uma etapa sem duplicar pontos. |

### Corrida, perfil e pintura

- **Single Player** oferece Standard e Endurance. Proposta: incluir **Time Lap** como terceira opção para gravar uma tentativa sem entrar em Ghost Battle. **Grand Prix** tem entrada própria no menu principal.
- Reaproveitar **Secret Cars** em todas as pistas e **Reverse Tracks**. A base atual mantém Super Beginner no sentido normal. Mostrar a limitação até verificar a compatibilidade com a ROM.
- Separar o nome do perfil, o número de jogador de 1 a 8 que determina a pintura original e o slot do Archipelago. Validar como a ROM seleciona essas pinturas e se a troca exige reiniciar o arcade.
- **Custom Paint** desligado recupera a pintura do jogador sem apagar seu desenho. Ligado aplica a pintura ativa do GT escolhido. Manter as cores primária e secundária, rodas, acabamento, número, cinco pinturas por GT e código compartilhável. Verificar a correspondência entre miniatura, modelo 3D e corrida. Avaliar carros secretos separadamente.
- **Options** reúne nome do perfil/save, gráficos, áudio, controles, giroscópio, acessibilidade e armazenamento. Propor migração das preferências existentes para o primeiro perfil. Confirmar antes de sobrescrever ou excluir dados.
- **Archipelago** reutiliza os controles de preparação de corrida e mantém conexão e desbloqueios próprios. Separar o progresso por sala, equipe e slot. Nenhuma corrida local ou do Grand Prix gera checks. Nenhuma corrida de Archipelago altera a campanha, pontos ou recordes locais. Um desbloqueio ou bloqueio em um modo não afeta o outro. Testar a troca de modo com o mesmo perfil e o retorno após desconexão.

### Perfis locais e tela dividida

Cada perfil possui garagem, cinco pinturas por GT, estatísticas, configurações, recordes pessoais e progresso próprios. Trocar de perfil deve restaurar tudo antes da próxima corrida. Validar com dois perfis que usam o mesmo carro com pinturas diferentes, inclusive após fechar o jogo. A progressão local pode evoluir independentemente do Archipelago. O GT Studio continua livre.

Para Split Screen, propor a escolha de um perfil diferente por controle. Cada participante traz seus comandos e sua pintura e recebe apenas os próprios resultados. Usar os gráficos e o áudio do anfitrião para a saída comum. Convidado temporário e gravação simultânea ainda precisam de validação.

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

Antes de construir a biblioteca, gravar uma corrida curta e tentar reproduzi-la em outra execução. O [motor atual](https://github.com/oLucasRFA/scudrace-plus-web/blob/8c0e87b9e846fc14cb1e6c2f6568bdc50120c925/engine-host.js) separa a simulação dos quadros exibidos. Registrar pelo relógio da simulação. Conferir se estado inicial e entradas reproduzem os mesmos eventos. Se houver divergência, avaliar pontos de sincronização ou trajetórias gravadas. Uma trajetória do jogador sozinha não reproduz os adversários de uma corrida completa.

- Gravar automaticamente cada corrida jogada. Excluir demonstrações e reproduções para evitar duplicatas. Proposta: identificar abandonos e desconexões como incompletos e mantê-los fora do Ghost Battle.
- No Windows portátil, usar a pasta `replays/` ao lado do executável lançado pelo usuário. Testar o pacote real para evitar o diretório temporário de extração do Electron. Se faltar permissão ou espaço, oferecer outro destino. No Android, propor armazenamento do app e importação/exportação pelo seletor do sistema.
- Guardar versão do formato, revisão do motor, modo, pista, sentido, voltas, veículo, câmbio, pintura e tempos. Separar dados de reprodução de configurações privadas. Nunca incluir ROM, credenciais ou conteúdo de chat. Validar tamanho, formato e compatibilidade antes da importação. Confirmar exclusões.
- Permitir assistir a corridas de outros jogadores. Para disputar, aceitar apenas **Time Lap** completo e compatível. Comparar pista, sentido, regras e voltas. Decidir se carro e câmbio precisam coincidir. Não permitir que um fantasma gere ultrapassagens ou recompensas.

### Testes técnicos antecipados

Logo após a primeira corrida pelo menu novo, investigar em paralelo ao planejamento dos modos:

1. Como iniciar e encerrar cada modo e selecionar pinturas 1 a 8 na revisão atual do motor.
2. Se a reprodução permanece sincronizada ao mudar FPS e resolução. Medir também o espaço ocupado por minuto e o custo de gravar.
3. Se a rede atual permite LAN sem serviços externos e se duas vistas independentes podem compartilhar uma simulação. Medir memória, tempo por quadro, áudio e latência dos controles antes de prometer quantidade de jogadores ou suporte móvel em tela dividida.

## Decisões para a próxima conversa

- Time Lap será uma prova de melhor volta, uma corrida contra o tempo total ou terá as duas classificações?
- Grand Prix: quantos pilotos pontuam, qual o critério de desempate e o que acontece quando o tempo acaba?
- Endurance usa inicialmente a regra nativa do arcade. Avaliar uma duração personalizada em etapa futura.
- Split Screen deve permitir convidados sem perfil salvo?

A base inicial permanece WebAssembly e WebGPU. Avaliar uma versão nativa separadamente se os testes identificarem uma limitação concreta. Cada implementação deve ter seu próprio commit, atualizar o guia e ser testada com a ROM antes da validação. Referências: [arquitetura](architecture.md), [guia do jogador](playing.md), [GT Studio](paint-customization.md) e [mapeamento de memória](memory-mapping.md).
