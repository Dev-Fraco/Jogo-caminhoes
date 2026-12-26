package com.flexonix.tecladomouse;
import com.flexonix.tecladomouse.IKeyCallback;
interface IInputService {
    void destroy() = 16777114; // código reservado pelo Shizuku
    void setCallback(IKeyCallback cb) = 1;
    void setProfile(String json) = 2;
    void setDisplay(int width, int height) = 3;
    void setActive(boolean active) = 4;
    void learn(boolean on) = 5;
}
