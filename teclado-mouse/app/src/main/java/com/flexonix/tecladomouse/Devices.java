package com.flexonix.tecladomouse;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Acha teclados e mouses na saída do comando "getevent -p". */
final class Devices {
    static final class Device {
        final String path; String name = ""; boolean keyboard, mouse;
        Device(String path) { this.path = path; }
    }
    private static final Pattern ADD = Pattern.compile("add device \\d+: (\\S+)"), NAME = Pattern.compile("name:\\s+\"(.*)\""),
        TYPE = Pattern.compile("^\\s+(?:[A-Z]+ )?\\(?([0-9a-f]{4})\\)?:(.*)$"), CODE = Pattern.compile("(?<![\\w])([0-9a-f]{4})(?![\\w])");

    static List<Device> parse(String text) {
        List<Device> all = new ArrayList<>();
        Device d = null;
        int type = -1;
        Set<Integer> keys = new HashSet<>(), rel = new HashSet<>();
        for (String line : (text + "\nadd device 0: fim").split("\n")) {
            Matcher m = ADD.matcher(line);
            if (m.find()) {
                if (d != null) {
                    d.keyboard = keys.contains(Keys.W) && keys.contains(Keys.A) && keys.contains(Keys.SPACE);
                    d.mouse = rel.contains(0) && rel.contains(1) && keys.contains(Keys.MOUSE_LEFT);
                    if (d.keyboard || d.mouse) all.add(d);
                }
                d = new Device(m.group(1)); type = -1; keys.clear(); rel.clear();
                continue;
            }
            if (d == null) continue;
            if ((m = NAME.matcher(line)).find()) { d.name = m.group(1); continue; }
            String codes = line;
            if ((m = TYPE.matcher(line)).find()) { type = Integer.parseInt(m.group(1), 16); codes = m.group(2); }
            else if (line.contains("input props") || line.contains("events:")) { type = -1; continue; }
            if (type != 1 && type != 2) continue;
            m = CODE.matcher(codes);
            while (m.find()) (type == 1 ? keys : rel).add(Integer.parseInt(m.group(1), 16));
        }
        return all;
    }
    private Devices() {}
}
