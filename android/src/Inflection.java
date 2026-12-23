package local.nagi.immersao;

import java.io.*;
import java.util.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Reverse suffix rules shared with the Windows reader. Offsets refer to the unmodified text. */
final class Inflection {
    private static final class Rule {
        final String from, to, suffix, replacement;
        final boolean whole;
        Rule(String[] row, String ending, String base) {
            from = row[0];
            to = row[1];
            suffix = ending.equals("-") ? "" : ending;
            replacement = base.equals("-") ? "" : base;
            whole = row.length > 4 && row[4].equals("=");
        }
    }
    private static final class Node {
        final String text, state;
        final int depth;
        Node(String value, String stage, int n) {
            text = value;
            state = stage;
            depth = n;
        }
    }
    private final List<Rule> rules = new ArrayList<>();

    Inflection(InputStream data) throws IOException {
        try (BufferedReader in = new BufferedReader(new InputStreamReader(data, UTF_8))) {
            String line;
            while ((line = in.readLine()) != null) {
                if (line.isEmpty() || line.startsWith("#")) continue;
                String[] row = line.split("\\s+");
                for (String suffix : row[2].split("\\|"))
                    for (String replacement : row[3].split("\\|"))
                        rules.add(new Rule(row, suffix, replacement));
            }
        }
    }

    // Longest match wins for duplicate keys, never for unrelated shorter words.
    Map<String,String> scan(String text) {
        Map<String,String> keys = new LinkedHashMap<>();
        int length = Math.min(24, text.codePointCount(0, text.length()));
        for (int n = length; n > 0; --n) {
            String surface = text.substring(0, text.offsetByCodePoints(0, n));
            for (String key : variants(surface)) keys.putIfAbsent(key, surface);
        }
        return keys;
    }

    Set<String> variants(String surface) {
        Set<String> words = new LinkedHashSet<>();
        Set<String> seen = new HashSet<>();
        List<Node> queue = new ArrayList<>();
        words.add(surface);
        StringBuilder kana = new StringBuilder(surface);
        for (int i = 0; i < kana.length(); i++) {
            char c = kana.charAt(i);
            if (c >= 'ァ' && c <= 'ヶ') kana.setCharAt(i, (char)(c - 0x60));
        }
        words.add(kana.toString());
        for (String word : words) queue.add(new Node(word, "", 0));
        for (int i = 0; i < queue.size(); i++) {
            Node node = queue.get(i);
            if (node.depth >= 7 || node.state.equals("done")) continue;
            for (Rule r : rules) {
                if (node.state.isEmpty() ? r.from.startsWith("_") : !r.from.equals(node.state)) continue;
                if (!node.text.endsWith(r.suffix)) continue;
                int end = node.text.length() - r.suffix.length();
                if (end == 0 && !r.whole) continue;
                String next = node.text.substring(0, end) + r.replacement;
                if (!seen.add(r.to + ":" + next)) continue;
                if (!r.to.startsWith("_")) words.add(next);
                queue.add(new Node(next, r.to, node.depth + 1));
                if (queue.size() >= 48) return words;
            }
        }
        return words;
    }
}
