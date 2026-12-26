package local.nagi.immersao;

import static org.junit.Assert.assertEquals;
import org.junit.Test;

public class SeriesTitleTest {
    @Test public void onlyRemoveDuplicatedSeason(){
        SeriesTitle parsed = new SeriesTitle("僕のヒーローアカデミア６ 第6期 第15話","Vídeo");
        assertEquals("僕のヒーローアカデミア",parsed.series);
        assertEquals(" 第6期 第15話",parsed.suffix);
        assertEquals("作品86",new SeriesTitle("作品86 第6期 第3話","Vídeo").series);
        assertEquals("作品6",new SeriesTitle("作品6 第15話","Vídeo").series);
    }
}
