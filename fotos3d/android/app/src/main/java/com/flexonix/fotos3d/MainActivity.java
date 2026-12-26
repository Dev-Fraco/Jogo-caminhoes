package com.flexonix.fotos3d;

import android.os.Bundle;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(RecortePlugin.class);
        super.onCreate(savedInstanceState);
        // A IA leva alguns minutos: com a tela apagada o Android corta a conexão
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
}
