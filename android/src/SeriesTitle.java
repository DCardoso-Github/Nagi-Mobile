package local.nagi.immersao;

import org.json.*;
import java.util.*;
import java.util.regex.*;
import java.text.Normalizer;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Exact catalogue matches only. The file and full path never leave the device. */
final class SeriesTitle {
    static final Pattern COUNTER=Pattern.compile("(?iu)(?:第\\s*(\\d{1,4})\\s*([期巻話章])|(?:^|[\\s._-])(volume|vol|v|episode|ep|episódio|e|chapter|ch|capítulo|cap)\\.?\\s*#?(\\d{1,4})(?!\\d)|\\bS(\\d{1,2})E(\\d{1,4})\\b|(?:\\s+-\\s+|\\s+\\(|\\s+(?=0\\d))(\\d{1,3})\\)?$)");
    final String series,suffix;
    SeriesTitle(String raw,String kind){
        String base=Normalizer.normalize(raw,Normalizer.Form.NFKC).replace('_',' ').replaceAll("\\[[^\\]]{1,80}\\]"," ").trim();
        LinkedHashSet<String> counters=new LinkedHashSet<>();
        Matcher m=COUNTER.matcher(base);
        StringBuffer cleaned=new StringBuffer();
        while(m.find()){
            if(m.group(1)!=null)counters.add("第"+Integer.parseInt(m.group(1))+m.group(2));
            else if(m.group(3)!=null){
                char initial=Character.toLowerCase(m.group(3).charAt(0));
                String unit=initial=='v'?"巻":initial=='c'&&!kind.equals("Mangá")?"章":"話";
                counters.add("第"+Integer.parseInt(m.group(4))+unit);
            }else if(m.group(5)!=null){
                int season=Integer.parseInt(m.group(5));if(season>1)counters.add("第"+season+"期");
                counters.add("第"+Integer.parseInt(m.group(6))+"話");
            }else counters.add("第"+Integer.parseInt(m.group(7))+(kind.equals("Vídeo")?"話":"巻"));
            m.appendReplacement(cleaned," ");
        }
        m.appendTail(cleaned);
        String title=cleaned.toString().replaceAll("\\s+"," ").replaceAll("^[ .-]+|[ .-]+$","");
        series=title.isEmpty()?raw:title;
        suffix=title.isEmpty()||counters.isEmpty()?"":" "+String.join(" ",counters);
    }
    private static String canon(String s){return Normalizer.normalize(s,Normalizer.Form.NFKC).toLowerCase(Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]","");}
    private static final Map<String,String> cache=new HashMap<>();
    String resolve(String kind,boolean online){
        if(!online||series.length()<2)return series+suffix;
        String format=kind.equals("Vídeo")?"ANIME":"MANGA",key=kind+":"+series;
        try{
            if(cache.containsKey(key))return cache.get(key)+suffix;
            String query="query($q:String){Page(perPage:8){media(search:$q,type:"+format+"){title{native romaji english} synonyms format}}}";
            JSONObject payload=new JSONObject().put("query",query).put("variables",new JSONObject().put("q",series));
            HttpsURLConnection c=Drive.connect("https://graphql.anilist.co");
            c.setConnectTimeout(3500);c.setReadTimeout(4500);
            c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
            try{
                try(OutputStream out=c.getOutputStream()){out.write(payload.toString().getBytes(UTF_8));}
                if(c.getResponseCode()!=200)return series+suffix;
                JSONArray matches=new JSONObject(new String(Drive.read(c.getInputStream(),1<<20),UTF_8)).getJSONObject("data").getJSONObject("Page").getJSONArray("media");
                Set<String> exact=new HashSet<>();
                for(int j=0;j<matches.length();j++){
                    JSONObject media=matches.getJSONObject(j),names=media.getJSONObject("title");
                    if(format.equals("MANGA")&&kind.equals("Mangá")==media.optString("format").equals("NOVEL"))continue;
                    String nativeTitle=names.optString("native","");
                    if(nativeTitle.isEmpty()||nativeTitle.equals("null"))continue;
                    JSONArray aliases=media.optJSONArray("synonyms");
                    if(aliases==null)aliases=new JSONArray();
                    aliases.put(nativeTitle).put(names.optString("romaji")).put(names.optString("english"));
                    for(int i=0;i<aliases.length();i++)if(canon(series).equals(canon(aliases.optString(i))))exact.add(nativeTitle);
                }
                if(cache.size()>200)cache.clear();
                cache.put(key,exact.size()==1?exact.iterator().next():series);
                return cache.get(key)+suffix;
            }finally{c.disconnect();}
        }catch(Exception offline){return series+suffix;}
    }
}
