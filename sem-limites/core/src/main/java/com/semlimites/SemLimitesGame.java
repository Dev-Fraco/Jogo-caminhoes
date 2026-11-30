package com.semlimites;

import com.badlogic.gdx.Game;
import com.badlogic.gdx.Screen;
import com.semlimites.screens.LobbyScreen;
import com.semlimites.screens.TrainingScreen;

/** Ponto de entrada do jogo (compartilhado por Android e desktop). Troca as telas: lobby e sala de treinamento. */
public class SemLimitesGame extends Game {
    @Override
    public void create() {
        showLobby();
    }

    public void showLobby() {
        swap(new LobbyScreen(this));
    }

    public void showTraining() {
        swap(new TrainingScreen(this));
    }

    private void swap(Screen next) {
        Screen old = getScreen();
        setScreen(next);
        if (old != null) old.dispose();
    }
}
