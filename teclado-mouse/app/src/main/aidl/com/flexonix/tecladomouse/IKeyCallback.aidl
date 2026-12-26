package com.flexonix.tecladomouse;
oneway interface IKeyCallback {
    void onLearned(int code);
    void onActive(boolean active);
    void onDevices(String text);
    void onProblem(String text);
}
