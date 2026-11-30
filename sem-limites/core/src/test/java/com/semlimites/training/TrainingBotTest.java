package com.semlimites.training;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class TrainingBotTest {
    @Test
    void regioesPeloAlturaDoImpacto() {
        assertEquals(TrainingBot.Region.HEAD, TrainingBot.regionAt(1.7f));
        assertEquals(TrainingBot.Region.TORSO, TrainingBot.regionAt(1.2f));
        assertEquals(TrainingBot.Region.LEGS, TrainingBot.regionAt(0.4f));
    }

    @Test
    void danoPelaRegiao() {
        TrainingBot bot = new TrainingBot();
        assertEquals(50f, bot.hit(25f, 1.7f), 1e-4f);   // cabeça x2
        assertEquals(25f, bot.hit(25f, 1.2f), 1e-4f);   // tronco x1
        assertEquals(18.75f, bot.hit(25f, 0.4f), 1e-4f); // pernas x0,75
        assertEquals(3, bot.hits());
        assertEquals(1, bot.headshots());
        assertEquals(93.75f, bot.totalDamage(), 1e-4f);
    }

    @Test
    void botNuncaMorreNemPerdeVida() {
        TrainingBot bot = new TrainingBot();
        for (int i = 0; i < 1000; i++) bot.hit(500f, 1.7f);   // dano absurdo, muitas vezes
        assertTrue(bot.isAlive());
        assertEquals(1f, bot.healthFraction(), 0f);
        assertEquals(1000, bot.hits());
    }

    @Test
    void resetZeraContadoresSemAfetarAVida() {
        TrainingBot bot = new TrainingBot();
        bot.hit(25f, 1.2f);
        bot.resetCounters();
        assertEquals(0, bot.hits());
        assertEquals(0f, bot.totalDamage(), 0f);
        assertTrue(bot.isAlive());
    }
}
