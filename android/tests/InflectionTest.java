package local.nagi.immersao;

import java.io.*;
import java.util.*;
import org.junit.*;
import static org.junit.Assert.*;

public class InflectionTest {
    private Inflection lookup;

    @Before public void setup() throws Exception {
        lookup = new Inflection(new FileInputStream("android/assets/japanese.rules"));
    }

    @Test public void intermediateWordsAndOriginalSpans() {
        Map<String,String> keys = lookup.scan("将来の夢は週刊少年ジャンプまたはマーベルコミックスの編集者");
        for (String term : new String[]{"将来の夢", "将来", "将"}) assertEquals(term, keys.get(term));
        assertEquals("ショウライ", lookup.scan("ショウライ").get("しょうらい"));
        assertEquals("読んでいました", lookup.scan("読んでいましたが").get("読む"));
        assertEquals("𠮷", lookup.scan("𠮷野").get("𠮷"));
    }

    @Test public void chains() {
        String[][] cases = {{"書かせられませんでした","書く"}, {"食べちゃった","食べる"},
            {"来なかった","来る"}, {"勉強しなかった","勉強する"}, {"高くなかった","高い"},
            {"食べたくなかった","食べる"}, {"行ってきました","行く"}, {"チェックしました","チェックする"}};
        for (String[] pair : cases) assertTrue(pair[0], lookup.variants(pair[0]).contains(pair[1]));
        assertFalse(lookup.variants("読みました").contains("読み"));
        assertEquals(Collections.singleton("た"), lookup.variants("た"));
    }
}
