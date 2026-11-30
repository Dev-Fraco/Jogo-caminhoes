package com.semlimites.mira;

/**
 * Parâmetros da assistência magnética de mira (AimAssist). Tudo que afeta o comportamento fica aqui; nenhuma
 * outra classe guarda número mágico do sistema de mira.
 *
 * Unidades: graus para ângulos, segundos para tempo, 1/s para taxas de atração. Os valores são o ponto de
 * partida; os testes de AimAssistTests medem o efeito de cada um.
 */
final class AimTuning {
    private AimTuning() {}

    // ---- Aquisição (ao apertar o tiro) ----
    /** Liga o travamento instantâneo ao apertar o tiro. Desligado, a mira só é assistida depois de adquirir. */
    static boolean snapHabilitado = true;
    /** Raio do FOV de assistência, em graus, antes do multiplicador da categoria da arma (padrão do projeto). */
    static float fovBaseGrau = 15f;
    /**
     * Raio físico (m) em torno da linha da mira aceito para adquirir, além do FOV angular. Perto do boneco, o
     * abdômen fica muito abaixo da linha da mira e o ângulo passa do FOV mesmo estando a poucos centímetros
     * do retículo. Este raio cobre esse caso sem alargar o FOV para alvos distantes.
     */
    static float raioAcaoPerto = 0.6f;
    /** Diferença de ângulo (graus) abaixo da qual a distância vira critério de desempate. */
    static float desempateGrau = 0.3f;

    // ---- Atração magnética vertical (abdômen) ----
    /** Taxa mínima de atração vertical (1/s): força da atração com a mira perto do abdômen. 3x a antiga (4). */
    static float atracaoVerticalBase = 12f;
    /**
     * Memória da subida (s): a força que puxa a mira para baixo lembra a subida mais rápida recente do dedo e
     * só desaparece aos poucos. Assim, se o dedo desacelera de 2 para 1,5, o ímã ainda puxa com a força de 2.
     */
    static float memoriaResistenciaS = 0.25f;
    /** Ganho progressivo da atração conforme a distância angular do abdômen (1/s por grau). Desligado: 0. */
    static float atracaoVerticalPorGrau = 0f;
    /** Taxa da atração horizontal de acompanhamento (1/s). */
    static float atracaoHorizontal = 8f;
    /**
     * Força máxima absoluta da atração (°/s). Limita a correção magnética mesmo com a mira longe do abdômen:
     * sem isso, a resistência cresce sem teto e um arrasto intencional rápido também seria bloqueado. Com
     * 180°/s (dobro da antiga, 90), um dedo a 360°/s ainda sobe a 180°/s, e um dedo lento fica quase travado
     * (resistência 0,99).
     */
    static float velocidadeMaxGrauS = 180f;

    // ---- Entrada manual x força magnética ----
    /**
     * Resistência vertical: fração do movimento do dedo para cima que a força magnética desfaz (0 a 1).
     * Ex.: dedo sobe 1,0; resistência 0,99 → a mira sobe 0,01. Valor 0 = sem resistência. Sem limites: o
     * valor é usado como está. Com 1,0 a mira não sobe com o dedo.
     */
    static float limiteResistenciaVertical = 0.99f;
    /** Resistência horizontal: mesma regra para o giro lateral (mais leve, para o jogador conseguir girar). */
    static float limiteResistenciaHorizontal = 0.5f;
}
