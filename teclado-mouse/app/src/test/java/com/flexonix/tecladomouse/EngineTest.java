package com.flexonix.tecladomouse;

import static org.junit.Assert.*;
import java.util.*;
import org.junit.*;

public class EngineTest {
    static class Screen implements Engine.Fingers {
        final Map<Integer, float[]> now = new HashMap<>(); final List<String> log = new ArrayList<>(); float moved;
        public void down(int id, float x, float y) { assertNull("dedo repetido", now.put(id, new float[]{x, y})); log.add("down " + id); }
        public void move(int id, float x, float y) { float[] p = now.get(id); assertNotNull("mover sem encostar", p); moved += x - p[0]; now.put(id, new float[]{x, y}); }
        public void up(int id) { assertNotNull("soltar sem encostar", now.remove(id)); log.add("up " + id); }
    }
    final Screen s = new Screen(); final Engine e = new Engine(s); long t = 1000;
    void run(int ms) { for (int i = 0; i < ms; i += 8) e.tick(t += 8); }
    @Before public void start() { e.setProfile(Profile.fromJson(Profile.shooter().toJson())); e.setDisplay(2000, 1000); }

    @Test public void stickStartsAtCenterThenReachesEdge() {
        e.key(Keys.W, true, t);
        run(80);
        assertEquals(340, s.now.get(0)[0], 1); assertEquals(700 - 160, s.now.get(0)[1], 1);
        e.key(Keys.D, true, t); run(80); // diagonal, no mesmo raio
        assertEquals(340 + 113, s.now.get(0)[0], 1); assertEquals(700 - 113, s.now.get(0)[1], 1);
        assertEquals(Arrays.asList("down 0"), s.log);
        e.key(Keys.W, false, t); e.key(Keys.D, false, t); run(16);
        assertTrue(s.now.isEmpty());
    }
    @Test public void walkAimAndShootTogether() {
        e.key(Keys.W, true, t); e.key(Keys.MOUSE_LEFT, true, t); e.mouse(10, 0); run(24);
        assertEquals(new HashSet<>(Arrays.asList(0, 1, 2)), s.now.keySet());
        e.releaseAll(); assertTrue(s.now.isEmpty());
    }
    @Test public void aimKeepsAllMotionAcrossRecenters() {
        for (int i = 0; i < 200; i++) { e.mouse(20, 0); run(8); }
        assertEquals(4000, s.moved, 1);
        assertTrue(s.log.size() > 10);
        for (float[] p : s.now.values()) assertTrue(p[0] < 2000);
        run(600); assertTrue("mouse parado solta o dedo", s.now.isEmpty());
    }
    @Test public void quickTapLastsLongEnough() {
        e.key(Keys.SPACE, true, t); e.key(Keys.SPACE, false, t);
        assertEquals(1, s.now.size()); run(24); assertEquals(1, s.now.size()); run(24); assertEquals(0, s.now.size());
        e.wheel(Keys.WHEEL_UP, t); assertEquals(0, s.now.size());
    }
    @Test public void repeatedTapsNeverOverlap() {
        for (int i = 0; i < 20; i++) { e.key(Keys.SPACE, true, t); run(8); e.key(Keys.SPACE, false, t); run(8); }
        run(80); assertTrue(s.now.isEmpty());
        assertEquals(20, s.log.stream().filter(x -> x.startsWith("down")).count());
    }
    @Test public void swipeGoesUpAndLifts() {
        e.setProfile(Profile.runner());
        e.key(Keys.UP, true, t); run(40);
        assertTrue(s.now.get(0)[1] < 600); assertEquals(1000, s.now.get(0)[0], .1);
        run(60); assertTrue(s.now.isEmpty());
    }
    @Test public void findsKeyboardAndMouse() {
        String text = "add device 1: /dev/input/event5\n  bus:      0003\n  name:     \"USB Keyboard\"\n  events:\n    KEY (0001): 0001  0002  0010  0011  0012  001e  001f  0020 \n                0039  003b \n    LED (0011): 0000  0001 \n  input props:\n    <none>\n"
            + "add device 2: /dev/input/event2\n  name:     \"touchscreen\"\n  events:\n    KEY (0001): 014a \n    ABS (0003): 0000  : value 0, min 0, max 32767\n  input props:\n    INPUT_PROP_DIRECT\n"
            + "add device 3: /dev/input/event6\n  name:     \"USB Mouse\"\n  events:\n    KEY (0001): 0110  0111  0112 \n    REL (0002): 0000  0001  0008 \n  input props:\n    <none>\n"
            + "add device 4: /dev/input/event0\n  name:     \"gpio-keys\"\n  events:\n    KEY (0001): 0072  0073 \n";
        List<Devices.Device> d = Devices.parse(text);
        assertEquals(2, d.size());
        assertTrue(d.get(0).keyboard && !d.get(0).mouse && d.get(0).path.equals("/dev/input/event5"));
        assertTrue(d.get(1).mouse && !d.get(1).keyboard && d.get(1).name.equals("USB Mouse"));
    }
}
