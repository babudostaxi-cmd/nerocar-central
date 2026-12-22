# Nerocar Games — Guia rápido

Passageiros e motoristas cadastrados podem compartilhar a sala de jogos. Escolha um apelido e avatar, sente em uma mesa de dois lugares e selecione o jogo. O adversário precisa aceitar o desafio.

## Jogo da Velha
- Toque em uma casa livre na sua vez e coloque X ou O.
- Alinhe três símbolos iguais na horizontal, vertical ou diagonal.
- Se as nove casas estiverem ocupadas sem vencedor, a partida empata.

## Damas Rápidas
- Objetivo: capture as peças rivais ou deixe o adversário sem jogadas legais.
- Peça comum anda diagonalmente uma casa para frente e pode capturar em ambas as direções, pulando uma peça rival para uma casa livre.
- Capturas são obrigatórias. Se houver outra captura com a mesma peça, continue.
- Chegar à última fileira promove a peça a dama de alcance curto, que anda uma casa diagonal para frente ou para trás.
- Variante simplificada: não exige a maior sequência de captura. Empate após 80 jogadas sem captura.

## Dominó
- Cada mesa tem quatro cadeiras e aceita 2, 3 ou 4 jogadores. Cada jogador recebe sete peças; o monte tem 14, 7 ou 0 pedras, respectivamente. A primeira peça pode ser qualquer uma.
- Escolha uma peça que combine com uma das pontas da mesa e indique esquerda ou direita.
- Se não tiver encaixe, compre do monte. Se estiver vazio, passe a vez.
- Vence quem ficar sem peças. Se todos ficarem bloqueados, ganha quem tiver a menor soma dos pontos restantes; valores iguais dão empate.

## Conecte 4
- Toque numa coluna para soltar sua peça na casa livre mais baixa.
- Alinhe quatro peças da sua cor na vertical, horizontal ou diagonal.
- Colunas cheias não aceitam jogadas. Se o tabuleiro encher sem vencedor, empata.

## Partidas, perfis e segurança
- Partidas suspensas ficam salvas para retomada; não são perdidas automaticamente.
- Vitórias, empates e derrotas alimentam o ranking de jogos e as conquistas, sem alterar o ranking das corridas.
- Motoristas devem jogar somente estacionados. Ao receber corrida ou repasse, priorize o trabalho.
- Passageiros podem jogar enquanto aguardam; ao receber aviso de chegada, o jogo é pausado.
- O chat geral continua exclusivo dos motoristas oficiais e reservas habilitados.
- Não existem apostas em dinheiro. O perfil de jogos mostra somente apelido, avatar, modalidade de conta e conquistas.

## Arena: áudio, placar e provocações
- Ao abrir a galeria, começa uma trilha instrumental original com efeitos de convite, jogada, reação e resultado. Ajuste o volume ou silencie pelo controle no cabeçalho. O áudio pausa ao sair, entrar no chat ou perder a disponibilidade para jogar.
- Cada modalidade mostra vitórias e empates acumulados entre os dois adversários, além do indicador da partida (capturas, símbolos, fichas ou peças na mão). As informações são sincronizadas com a atualização da sala (aproximadamente 3 segundos).
- Toque numa das oito provocações prontas para enviar ao adversário. Há limite de cinco segundos entre envios e a reação recente fica visível por doze segundos. Não altera o ranking nem os pontos das corridas.
- Em celular na horizontal, o tabuleiro recebe um layout de paisagem. Nas Damas, cada jogador vê suas próprias peças na parte inferior, mantendo as coordenadas de jogada originais.

## Medalhas por modalidade
Cada jogo possui uma coleção independente de cinco medalhas: Bronze (1 vitória), Prata (5), Ouro (10), Diamante (50), Mestre (100). São 20 conquistas possíveis, calculadas pelas partidas concluídas de cada modalidade, incluindo as classificatórias. O perfil e o ranking exibem as medalhas e a próxima meta. Novas medalhas recebem aviso com confetes e som exclusivo; o aviso é confirmado ao tocar no botão ou após alguns segundos visível. A confirmação é salva no servidor. Medalhas obtidas antes da atualização ficam disponíveis sem repetir avisos antigos. Não há alteração nos rankings de jogos ou trabalho.

## Temporizadores e Dominó com quatro cadeiras
- Velha: 20 segundos, ao acabar passa a vez.
- Damas: 45 segundos, a máquina escolhe uma jogada legal e completa capturas obrigatórias.
- Dominó: 40 segundos, escolhe aleatoriamente uma pedra compatível; se não houver encaixe, compra até encontrar uma jogada ou passa quando o monte estiver vazio.
- Conecte 4: 30 segundos, escolhe aleatoriamente uma coluna disponível.
- Contagem e jogadas automáticas são autorizadas no servidor; o tempo de cada partida pausa em suspensões. As atualizações dependem das consultas da sala e não alteram o sistema de corridas.
- Oito mesas de Dominó, quatro cadeiras cada. A partir de dois jogadores sentados e disponíveis, inicia-se uma espera de 30 segundos. Os disponíveis que sentarem antes do começo entram na rodada; quem chegar depois a uma cadeira vaga apenas assiste, sem acesso às mãos nem opção de jogar. Após o resultado, a próxima rodada começa com nova espera de 30 segundos se houver pelo menos dois disponíveis. A vitória em grupo vale um único resultado por jogador no ranking de Dominó e no ranking de jogos. As partidas antigas de dois jogadores são preservadas.
- Em mesa pausada de grupo, os participantes podem encerrar sem pontuação. Em qualquer partida, a prioridade continua sendo a corrida.
- Migrações em ordem: `nerocar-games-temporizadores.sql`, `nerocar-games-domino-grupo.sql`, `nerocar-games-domino-mesas-automaticas.sql`, `nerocar-games-domino-grupo-reacoes.sql`.

## Tolerância de ausência e cadeiras acessíveis
- O botão Sentar tem alto contraste amarelo, área de toque mínima de 47 px e texto maior; a galeria de Dominó usa uma mesa por linha no retrato e duas no modo paisagem.
- Minimizar o aplicativo não envia a ação de saída imediatamente. O áudio é suspenso e a presença fica válida por até 60 segundos desde a última resposta; retornar dentro desse intervalo solicita o estado atualizado da mesma partida. Sem resposta por 60 segundos, o jogador sai da sala e a partida é preservada/pausada. Enquanto o jogador estiver ausente dentro do limite, as regras de temporizador e jogadas automáticas permanecem válidas. Corridas, repasses e bloqueios continuam pausando o jogo imediatamente. Caso o Android encerre o WebView, a interface pode precisar ser reaberta para retomar a partida.

- As pedras do dominó (incluindo mão, mesa e pontas) são exibidas com pintas tradicionais de zero a seis; a lógica e os identificadores numéricos internos permanecem inalterados.
