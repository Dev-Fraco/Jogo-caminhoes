package com.exemplo.jogo3d;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Salas online (fase 1): servidor e cliente reais, por sockets em localhost, na mesma porta livre.
 * Cobre criar, entrar por código, estado, pronto, iniciar, sair, lotação e corrida de entradas.
 */
public class SalaRedeTests {
    static int pass = 0, fail = 0;

    static void check(String name, boolean ok, String info) {
        System.out.println((ok ? "  OK   " : "  FALHA") + "  " + name + (info.isEmpty() ? "" : "  [" + info + "]"));
        if (ok) pass++; else fail++;
    }

    /** Roda a ação e devolve o motivo da falha (ou null se deu certo). */
    static String motivo(Runnable acao) {
        try {
            acao.run();
            return null;
        } catch (SalaRede.Falha f) {
            return f.getMessage();
        }
    }

    public static void main(String[] args) throws Exception {
        ServidorSalas servidor = new ServidorSalas(0);
        servidor.iniciar();
        final int portaUsada = servidor.porta();
        SalaRede.host = "127.0.0.1";
        SalaRede.porta = portaUsada;

        System.out.println("== Criar sala ==");
        String codigo = SalaRede.criar(2, 2, "Mapa", "Ana");
        check("criar devolve um código de 6 dígitos", codigo.matches("\\d{6}"), codigo);

        System.out.println("== Entrar por código ==");
        int[] bia = SalaRede.entrar(codigo, "Bia");
        check("Bia entra na equipe B (a outra equipe tem só a Ana)", bia[0] == Sala.B && bia[1] == 0,
                bia[0] + "/" + bia[1]);
        check("nome repetido é recusado", "NOME_EM_USO".equals(motivo(() -> SalaRede.entrar(codigo, "Ana"))), "");
        check("código inexistente é recusado", "CODIGO_INVALIDO".equals(motivo(() -> SalaRede.entrar("000000", "Caio"))), "");
        check("nome com TAB é recusado", "NOME_INVALIDO".equals(motivo(() -> SalaRede.entrar(codigo, "Ca\tio"))), "");
        check("nome vazio é recusado", motivo(() -> SalaRede.entrar(codigo, "   ")) != null, "");

        System.out.println("== Estado ==");
        SalaRede.Estado e = SalaRede.estado(codigo);
        check("líder é a Ana", "Ana".equals(e.lider), e.lider);
        check("estado mostra Ana na equipe A e Bia na B", "Ana".equals(e.nomes[Sala.A][0]) && "Bia".equals(e.nomes[Sala.B][0]), "");
        check("o líder já começa pronto (regra do jogo); a Bia não", e.prontos[Sala.A][0] && !e.prontos[Sala.B][0], "");
        check("sala ainda não iniciada", !e.iniciada, "");

        System.out.println("== Pronto e iniciar ==");
        check("iniciar sem todos prontos é recusado", motivo(() -> SalaRede.iniciar(codigo, "Ana")) != null, "");
        SalaRede.pronto(codigo, "Ana", true);
        SalaRede.pronto(codigo, "Bia", true);
        e = SalaRede.estado(codigo);
        check("pronto aparece no estado", e.prontos[Sala.A][0] && e.prontos[Sala.B][0], "");
        String mIni = motivo(() -> SalaRede.iniciar(codigo, "Ana"));
        check("com todos prontos, o líder inicia", mIni == null, "motivo: " + mIni);
        check("depois de iniciar, o estado mostra iniciada", SalaRede.estado(codigo).iniciada, "");
        check("não se inicia duas vezes", motivo(() -> SalaRede.iniciar(codigo, "Ana")) != null, "");

        System.out.println("== Lotação (2x2 = 4 jogadores) ==");
        String c2 = SalaRede.criar(2, 2, "Mapa", "Dani");
        SalaRede.entrar(c2, "Eli");
        SalaRede.entrar(c2, "Fabi");
        SalaRede.entrar(c2, "Gabi");
        check("a quinta pessoa é recusada: sala cheia",
                "SALA_CHEIA".equals(motivo(() -> SalaRede.entrar(c2, "Hugo"))), "");

        System.out.println("== Sair e fechar sala vazia ==");
        SalaRede.sair(c2, "Eli");
        check("depois que alguém sai, há vaga de novo", motivo(() -> SalaRede.entrar(c2, "Hugo")) == null, "");

        System.out.println("== Corrida: 20 pessoas tentam 4 vagas ao mesmo tempo ==");
        String c3 = SalaRede.criar(2, 2, "Mapa", "Lia");
        AtomicInteger entraram = new AtomicInteger();
        CountDownLatch partida = new CountDownLatch(1);
        List<Thread> ts = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            final int n = i;
            Thread t = new Thread(() -> {
                try {
                    partida.await();
                    SalaRede.entrar(c3, "J" + n);
                    entraram.incrementAndGet();
                } catch (Exception ex) {
                    // recusado: esperado para quem chegou depois das vagas
                }
            });
            ts.add(t);
            t.start();
        }
        partida.countDown();
        for (Thread t : ts) t.join();
        // A Lia já ocupa uma vaga: só 3 das 20 tentativas podem entrar
        check("exatamente 3 entram (a Lia ocupa a 4ª vaga)", entraram.get() == 3, "entraram " + entraram.get());
        SalaRede.Estado cheio = SalaRede.estado(c3);
        int ocupados = 0;
        for (int eq = 0; eq < 2; eq++) for (String nome : cheio.nomes[eq]) if (nome != null) ocupados++;
        check("a sala não passa de 4 ocupados", ocupados == 4, "ocupados " + ocupados);

        System.out.println("== Sala fecha quando esvazia ==");
        String c4 = SalaRede.criar(1, 1, "Mapa", "Max");
        SalaRede.sair(c4, "Max");
        check("sala vazia some: código deixa de existir", "CODIGO_INVALIDO".equals(motivo(() -> SalaRede.estado(c4))), "");

        System.out.println("== Espelho da sala online (o que a tela desenha) ==");
        String cm = SalaRede.criar(2, 2, "Mapa", "Nina");
        SalaRede.entrar(cm, "Olga");
        SalaOnline on = new SalaOnline(cm, "Nina", "Mapa");
        check("antes do primeiro estado, o espelho ainda não existe", on.espelho() == null, "");
        on.receber(SalaRede.estado(cm));
        on.aplicar();
        Sala esp = on.espelho();
        check("o espelho mostra Nina na equipe A e Olga na B",
                "Nina".equals(esp.nomes[Sala.A][0]) && "Olga".equals(esp.nomes[Sala.B][0]), "");
        check("o espelho mostra o líder pronto e a Olga ainda não", esp.prontos[Sala.A][0] && !esp.prontos[Sala.B][0], "");
        SalaRede.pronto(cm, "Olga", true);
        on.receber(SalaRede.estado(cm));
        on.aplicar();
        check("quando a Olga fica pronta, o espelho atualiza", esp.prontos[Sala.B][0], "");
        check("o espelho é o mesmo objeto nas atualizações", on.espelho() == esp, "");
        check("antes de iniciar, o espelho não está iniciado", !on.iniciada() && !esp.iniciada(), "");
        SalaRede.iniciar(cm, "Nina");
        on.receber(SalaRede.estado(cm));
        on.aplicar();
        check("quando o servidor inicia, o espelho e iniciada() avisam", on.iniciada() && esp.iniciada(), "");
        SalaRede.sair(cm, "Olga");
        on.receber(SalaRede.estado(cm));
        on.aplicar();
        check("quando a Olga sai, a vaga dela aparece livre no espelho", esp.nomes[Sala.B][0] == null, "");
        SalaRede.sair(cm, "Nina");
        String depois = motivo(() -> SalaRede.estado(cm));
        check("sala sem ninguém deixa de existir (o espelho recebe CODIGO_INVALIDO)", "CODIGO_INVALIDO".equals(depois), "");
        SalaOnline fim = new SalaOnline(cm, "Nina", "Mapa");
        fim.sinalizarFechada();
        check("sinalizar fechada é visível para a tela", fim.fechada(), "");

        System.out.println("== Mesmas regras por HTTP (hospedagem gratuita) ==");
        ServidorSalas web = ServidorSalas.http(0);
        web.iniciar();
        String enderecoAntigo = SalaRede.host;
        int portaAntiga = SalaRede.porta;
        SalaRede.host = "http://127.0.0.1:" + web.porta();
        String ch = SalaRede.criar(2, 2, "Mapa", "Web1");
        check("por HTTP: criar devolve um código", ch.matches("\\d{6}"), ch);
        int[] wb = SalaRede.entrar(ch, "Web2");
        check("por HTTP: entrar coloca na equipe B", wb[0] == Sala.B, "");
        SalaRede.pronto(ch, "Web2", true);
        check("por HTTP: estado mostra os dois", "Web2".equals(SalaRede.estado(ch).nomes[Sala.B][0]), "");
        String semSala = motivo(() -> SalaRede.estado("000000"));
        check("por HTTP: erro de negócio chega igual", "CODIGO_INVALIDO".equals(semSala), "");
        web.fechar();
        SalaRede.host = enderecoAntigo;
        SalaRede.porta = portaAntiga;

        System.out.println("== Partida compartilhada: estado e dano entre dois jogadores ==");
        String cp = SalaRede.criar(2, 2, "Mapa", "Luz");
        SalaRede.entrar(cp, "Bento");
        SalaRede.pronto(cp, "Bento", true);
        SalaRede.iniciar(cp, "Luz");
        SalaRede.Sincronia s1 = SalaRede.sincronizar(cp, "Luz", 10f, 20f, 1.5f, true, 100f);
        check("sem outros jogadores ainda, a lista vem vazia", s1.outros.isEmpty() && s1.danos.isEmpty(), "");
        SalaRede.Sincronia s2 = SalaRede.sincronizar(cp, "Bento", -4f, 7f, 0.25f, true, 100f);
        check("Bento vê a Luz na posição enviada", s2.outros.size() == 1 && s2.outros.get(0).nome.equals("Luz")
                && Math.abs(s2.outros.get(0).x - 10f) < 1e-3f && Math.abs(s2.outros.get(0).z - 20f) < 1e-3f,
                s2.outros.isEmpty() ? "" : s2.outros.get(0).nome + " " + s2.outros.get(0).x);
        s1 = SalaRede.sincronizar(cp, "Luz", 10f, 20f, 1.5f, true, 100f);
        check("Luz vê o Bento na posição dele", s1.outros.size() == 1 && Math.abs(s1.outros.get(0).x + 4f) < 1e-3f, "");
        SalaRede.dano(cp, "Luz", "Bento", 25f);
        s2 = SalaRede.sincronizar(cp, "Bento", -4f, 7f, 0.25f, true, 75f);
        check("Bento recebe o dano avisado pela Luz", s2.danos.size() == 1 && "Luz".equals(s2.danos.get(0)[0])
                && "25.0".equals(s2.danos.get(0)[1]), s2.danos.isEmpty() ? "nenhum" : s2.danos.get(0)[1]);
        s2 = SalaRede.sincronizar(cp, "Bento", -4f, 7f, 0.25f, true, 75f);
        check("o dano é entregue uma vez só", s2.danos.isEmpty(), "");
        s1 = SalaRede.sincronizar(cp, "Luz", 10f, 20f, 1.5f, true, 100f);
        check("Luz vê a vida do Bento", s1.outros.size() == 1 && Math.abs(s1.outros.get(0).vida - 75f) < 1e-3f, "");
        check("nome com ';' é recusado na partida", motivo(() -> SalaRede.sincronizar(cp, "A;B", 0f, 0f, 0f, true, 1f)) != null, "");

        System.out.println("== Emotes na partida: o emote de um jogador chega aos outros ==");
        SalaRede.sincronizar(cp, "Luz", 10f, 20f, 1.5f, true, 100f, 3, 2);   // Luz faz o emote 2 (espaço 2), seq 3
        s2 = SalaRede.sincronizar(cp, "Bento", -4f, 7f, 0.25f, true, 75f, 0, -1);
        check("Bento vê o emote da Luz (contador e espaço)", s2.outros.size() == 1
                && s2.outros.get(0).emoteSeq == 3 && s2.outros.get(0).emoteIdx == 2,
                s2.outros.isEmpty() ? "" : s2.outros.get(0).emoteSeq + "/" + s2.outros.get(0).emoteIdx);
        s1 = SalaRede.sincronizar(cp, "Luz", 10f, 20f, 1.5f, true, 100f, 3, 2);
        check("Luz vê o Bento sem emote (contador 0)", s1.outros.size() == 1 && s1.outros.get(0).emoteSeq == 0,
                "");

        System.out.println("== BANDEIRÃO: um por jogador, some sozinho e sai com o dono ==");
        SalaRede.Sincronia bandAna = SalaRede.sincronizar(cp, "Luz", 0f, 0f, 0f, true, 100f);
        check("sem bandeirões no início", bandAna.bandeiras.isEmpty(), "");
        long b1 = SalaRede.colocarBandeira(cp, "Luz", 4f, 6f, 1.2f);
        long b2 = SalaRede.colocarBandeira(cp, "Luz", 5f, 7f, 0.4f);
        check("o segundo bandeirão da Luz tem id maior", b2 > b1, b1 + " < " + b2);
        SalaRede.Sincronia vistoPeloBento = SalaRede.sincronizar(cp, "Bento", -4f, 7f, 0.25f, true, 75f);
        check("só o último bandeirão da Luz fica no mapa (o primeiro foi substituído)",
                vistoPeloBento.bandeiras.size() == 1 && vistoPeloBento.bandeiras.get(0).id == b2,
                vistoPeloBento.bandeiras.size() + " bandeirões");
        check("o bandeirão traz dono, posição e tempo restante do servidor",
                "Luz".equals(vistoPeloBento.bandeiras.get(0).dono)
                        && Math.abs(vistoPeloBento.bandeiras.get(0).x - 5f) < 1e-3f
                        && vistoPeloBento.bandeiras.get(0).restanteMs > 29000L
                        && vistoPeloBento.bandeiras.get(0).restanteMs <= 30000L,
                String.valueOf(vistoPeloBento.bandeiras.isEmpty() ? -1 : vistoPeloBento.bandeiras.get(0).restanteMs));
        long b3 = SalaRede.colocarBandeira(cp, "Bento", -4f, 7f, 0f);
        SalaRede.Sincronia ambos = SalaRede.sincronizar(cp, "Luz", 0f, 0f, 0f, true, 100f);
        check("cada jogador tem o seu: Luz e Bento juntos no mapa", ambos.bandeiras.size() == 2, ambos.bandeiras.size() + "");
        check("bandeirão com número inválido é recusado",
                "DADOS_INVALIDOS".equals(motivo(() -> SalaRede.colocarBandeira(cp, "Luz", Float.NaN, 0f, 0f))), "");
        check("quem não está na partida não crava bandeirão",
                "NAO_NA_PARTIDA".equals(motivo(() -> SalaRede.colocarBandeira(cp, "Fantasma", 0f, 0f, 0f))), "");
        check("bandeirão fora do mapa é recusado",
                "FORA_DO_MAPA".equals(motivo(() -> SalaRede.colocarBandeira(cp, "Luz", 1e6f, 0f, 0f))), "");
        SalaRede.sair(cp, "Bento");
        SalaRede.Sincronia depoisDeSair = SalaRede.sincronizar(cp, "Luz", 0f, 0f, 0f, true, 100f);
        check("quem sai leva o bandeirão dele: só o da Luz continua",
                depoisDeSair.bandeiras.size() == 1 && "Luz".equals(depoisDeSair.bandeiras.get(0).dono), "");
        long velhoTempo = ServidorSalas.DURACAO_BANDEIRA_MS;
        ServidorSalas.DURACAO_BANDEIRA_MS = 400L;
        SalaRede.colocarBandeira(cp, "Luz", 2f, 2f, 0f);
        try {
            Thread.sleep(700);
        } catch (InterruptedException ie) {
            Thread.currentThread().interrupt();
        }
        SalaRede.Sincronia vencido = SalaRede.sincronizar(cp, "Luz", 0f, 0f, 0f, true, 100f);
        ServidorSalas.DURACAO_BANDEIRA_MS = velhoTempo;
        check("o bandeirão some sozinho quando o tempo do servidor acaba", vencido.bandeiras.isEmpty(),
                vencido.bandeiras.size() + " ainda no mapa");

        System.out.println("== Mensagens de erro para o jogador ==");
        check("SALA_CHEIA vira mensagem em português", SalaUi.mensagemFalha("SALA_CHEIA").contains("cheia"), "");
        check("SEM_CONEXAO explica o que verificar", SalaUi.mensagemFalha("SEM_CONEXAO").contains("conexão"), "");
        check("motivo desconhecido não quebra a tela", SalaUi.mensagemFalha("XYZ").contains("XYZ"), "");

        System.out.println("== Formato e conexão ==");
        check("formato inválido é recusado", "FORMATO_INVALIDO".equals(motivo(() -> SalaRede.criar(9, 9, "Mapa", "X"))), "");
        servidor.fechar();
        SalaRede.porta = portaUsada;   // mesma porta, agora sem servidor
        check("sem servidor: falha de conexão", "SEM_CONEXAO".equals(motivo(() -> SalaRede.estado("123456"))), "");

        System.out.println("\nRESULTADO: " + pass + " ok, " + fail + " falhas");
        System.exit(fail == 0 ? 0 : 1);
    }
}
