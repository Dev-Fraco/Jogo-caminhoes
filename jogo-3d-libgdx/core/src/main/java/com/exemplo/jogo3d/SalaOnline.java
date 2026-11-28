package com.exemplo.jogo3d;

/**
 * Sala ligada ao servidor, vista pelo aparelho. A rede (outra thread) entrega o último estado com
 * {@link #receber}; a tela, na thread de desenho, chama {@link #aplicar} e usa {@link #espelho()} como se
 * fosse uma {@link Sala} local. Assim as regras de desenho e de botão continuam as mesmas.
 */
final class SalaOnline {
    final String codigo;
    final String nome;          // o nome deste aparelho nesta sala
    private final String mapa;

    private volatile SalaRede.Estado recebido;
    private volatile boolean fechada;
    private volatile String aviso = "";
    private Sala espelho;        // só a thread de desenho mexe aqui

    SalaOnline(String codigo, String nome, String mapa) {
        this.codigo = codigo;
        this.nome = nome;
        this.mapa = mapa;
    }

    /** Chamado pela thread de rede com o estado mais recente do servidor. */
    void receber(SalaRede.Estado e) { recebido = e; }

    /** A sala deixou de existir no servidor. */
    void sinalizarFechada() { fechada = true; }

    boolean fechada() { return fechada; }

    void avisar(String m) { aviso = m == null ? "" : m; }

    String aviso() { return aviso; }

    /** Partida já começou no servidor (o líder iniciou). */
    boolean iniciada() {
        SalaRede.Estado e = recebido;
        return e != null && e.iniciada;
    }

    /** Thread de desenho: copia o último estado recebido para o espelho. */
    void aplicar() {
        SalaRede.Estado e = recebido;
        if (e == null) return;
        if (espelho == null || espelho.tamanho[Sala.A] != e.tamanho[Sala.A] || espelho.tamanho[Sala.B] != e.tamanho[Sala.B]) {
            espelho = new Sala(codigo, e.tamanho[Sala.A], e.tamanho[Sala.B], mapa, e.lider);
        }
        for (int eq = Sala.A; eq <= Sala.B; eq++) {
            for (int i = 0; i < e.tamanho[eq]; i++) {
                espelho.nomes[eq][i] = e.nomes[eq][i];
                espelho.prontos[eq][i] = e.prontos[eq][i];
            }
        }
        if (e.iniciada) espelho.marcarIniciada();
    }

    /** Espelho da sala (null até chegar o primeiro estado). */
    Sala espelho() { return espelho; }
}
