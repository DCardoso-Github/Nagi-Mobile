package local.nagi.immersao;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.*;

/** Only compare siblings. A series with several possible matches needs manual selection. */
final class SubtitleMatch {
    private static final Pattern LANGUAGE = Pattern.compile(
        "(?:^|[ ._\\-\\[(【]+)(?:ja|jp|jpn|japanese|日本語)(?:[ ._\\-\\])】]*(?:cc|sdh|forced|full|default|字幕))*[ ._\\-\\])】]*$");
    private static final Pattern NUMBERS = Pattern.compile("[0-9]+");

    private static String stem(String file) {
        int dot = file.lastIndexOf('.');
        return Normalizer.normalize(dot > 0 ? file.substring(0, dot) : file, Normalizer.Form.NFKC)
            .toLowerCase(Locale.ROOT).trim();
    }
    private static String key(String name) {
        String clean = name.replaceAll("\\[(?:\\d{3,4}p|[a-f0-9]{8}|(?:web|bd|bluray|x26[45]|hevc|av1)[^\\]]*)\\]", " ")
            .replaceAll("[\\[\\] ._\\-]+"," ").trim();
        Matcher m = NUMBERS.matcher(clean);
        StringBuffer result = new StringBuffer();
        while (m.find()) m.appendReplacement(result, m.group().replaceFirst("^0+(?=\\d)",""));
        m.appendTail(result);
        return result.toString().replace(" ","");
    }
    static int rank(String video, String subtitle) {
        String base = stem(video), name = stem(subtitle);
        if(base.equals(name))return 1;
        Matcher language = LANGUAGE.matcher(name);
        boolean japanese = language.find();
        if(japanese)name=name.substring(0,language.start()).trim();
        if(name.equals(base))return 0;
        String token=key(base);
        if(token.isEmpty()||!token.equals(key(name)))return -1;
        return japanese?2:3;
    }
    static int best(String video, List<String> subtitles) {
        int chosen=-1, score=Integer.MAX_VALUE;
        for(int i=0;i<subtitles.size();i++){
            int next=rank(video,subtitles.get(i));
            if(next<0)continue;
            if(next==score)chosen=-1;
            if(next<score){chosen=i;score=next;}
        }
        return chosen;
    }
}
