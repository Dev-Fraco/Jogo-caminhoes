package com.semlimites.mira;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

/** Executa a suíte do sistema de mira (AimAssistTests) e falha se houver qualquer checagem reprovada. */
class AimAssistSuiteTest {
    @Test
    void suiteDaMiraSemFalhas() {
        assertEquals(0, AimAssistTests.runAll(), "falhas na suíte de mira (ver saída acima)");
    }
}
