package com.flexonix.bingo;

import android.app.Activity;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.WebView;

public class MainActivity extends Activity {
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        getWindow().setStatusBarColor(0xFFA3152A);
        WebView w = new WebView(this);
        w.setBackgroundColor(0xFFD42A35);
        w.getSettings().setJavaScriptEnabled(true);
        w.getSettings().setDomStorageEnabled(true);
        w.getSettings().setTextZoom(100);
        setContentView(w);
        w.loadUrl("file:///android_asset/index.html");
    }
}
