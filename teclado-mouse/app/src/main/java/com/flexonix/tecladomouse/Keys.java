package com.flexonix.tecladomouse;

/** Códigos do Linux (evdev) para teclas e botões do mouse, com os nomes mostrados na tela. */
final class Keys {
    static final int MOUSE_LEFT = 0x110, MOUSE_RIGHT = 0x111, MOUSE_MIDDLE = 0x112;
    static final int WHEEL_UP = 0x10001, WHEEL_DOWN = 0x10002;
    static final int F1 = 59, SPACE = 57, W = 17, A = 30, S = 31, D = 32, R = 19, F = 33, C = 46, E = 18, Q = 16, G = 34;
    static final int UP = 103, DOWN = 108, LEFT = 105, RIGHT = 106, SHIFT = 42;

    private static final String[] NAMES = {
        "", "Esc", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=", "Apagar", "Tab",
        "Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P", "[", "]", "Enter", "Ctrl",
        "A", "S", "D", "F", "G", "H", "J", "K", "L", ";", "'", "`", "Shift", "\\",
        "Z", "X", "C", "V", "B", "N", "M", ",", ".", "/", "Shift D", "Num *", "Alt", "Espaço", "Caps",
        "F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "Num", "Scroll",
        "Num 7", "Num 8", "Num 9", "Num -", "Num 4", "Num 5", "Num 6", "Num +", "Num 1", "Num 2", "Num 3", "Num 0", "Num ." };

    static boolean isMouse(int code) { return code >= 0x110 && code <= 0x117 || code == WHEEL_UP || code == WHEEL_DOWN; }

    static String name(int code) {
        if (code > 0 && code < NAMES.length) return NAMES[code];
        switch (code) {
            case 0: return "?";
            case 86: return "<"; case 87: return "F11"; case 88: return "F12"; case 96: return "Num Enter"; case 97: return "Ctrl D";
            case 100: return "Alt D"; case 102: return "Home"; case UP: return "↑"; case LEFT: return "←"; case RIGHT: return "→"; case DOWN: return "↓";
            case 104: return "PgUp"; case 107: return "End"; case 109: return "PgDn"; case 110: return "Ins"; case 111: return "Del"; case 125: return "Win";
            case MOUSE_LEFT: return "Clique"; case MOUSE_RIGHT: return "Clique dir."; case MOUSE_MIDDLE: return "Rodinha";
            case 0x113: return "Mouse 4"; case 0x114: return "Mouse 5"; case WHEEL_UP: return "Roda ↑"; case WHEEL_DOWN: return "Roda ↓";
            default: return "#" + code;
        }
    }
    private Keys() {}
}
