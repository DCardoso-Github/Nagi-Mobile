package local.nagi.immersao;

import static org.junit.Assert.*;
import java.util.Arrays;
import org.junit.Test;

public class SubtitleMatchTest {
    @Test public void episodeAndSeasonMustMatch(){
        String video="アニメ 第6期 第4話.mkv";
        assertEquals(2, SubtitleMatch.best(video,Arrays.asList("アニメ 第5期 第4話.srt","アニメ 第6期 第40話.srt","アニメ 第6期 第04話 [日本語].srt")));
        assertEquals(1, SubtitleMatch.best(video,Arrays.asList("アニメ 第6期 第4話.srt","アニメ 第6期 第4話.jpn.ass")));
        assertEquals(-1, SubtitleMatch.best(video,Arrays.asList("アニメ 第6期 第4話.ja.srt","アニメ 第6期 第4話.jpn.ass")));
        assertEquals(-1,SubtitleMatch.rank("Serie [04].mkv","Serie [05].srt"));
        assertEquals(2,SubtitleMatch.rank("Serie S02E004 [1080p].mp4","Serie.s2e4.ja.cc.vtt"));
    }
}
