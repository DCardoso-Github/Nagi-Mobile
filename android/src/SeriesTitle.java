package local.nagi.immersao;

import org.json.*;
import java.util.*;
import java.util.regex.*;
import java.text.Normalizer;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Parse locally and apply a catalogue entry only after confirmation. The file and full path never leave the device. */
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
        Matcher number=Pattern.compile("^(.*?[\\p{IsHan}\\p{IsKatakana}\\p{IsHiragana}ー])\\s*(\\d{1,4})$").matcher(title);
        if(number.matches()){
            int n=Integer.parseInt(number.group(2));
            if(n>1&&counters.contains("第"+n+"期"))title=number.group(1);
        }
        series=title.isEmpty()?raw:title;
        suffix=title.isEmpty()||counters.isEmpty()?"":" "+String.join(" ",counters);
    }
    static JSONArray search(String text, String kind) throws Exception {
        if(text==null||text.trim().isEmpty()||text.length()>120) throw new IOException();
        boolean video=Arrays.asList("Vídeo","Anime","Série","Filme").contains(kind);
        String query="query($q:String){Page(perPage:12){media(search:$q,type:"+(video?"ANIME":"MANGA")+
            "){id idMal title{native romaji english} format startDate{year} coverImage{large} genres description(asHtml:false) episodes chapters volumes}}}";
        JSONObject payload=new JSONObject().put("query",query).put("variables",new JSONObject().put("q",text.trim()));
        HttpsURLConnection c=Drive.connect("https://graphql.anilist.co");
        c.setConnectTimeout(6000); c.setReadTimeout(10000);
        c.setRequestMethod("POST");c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");
        try{
            try(OutputStream out=c.getOutputStream()){out.write(payload.toString().getBytes(UTF_8));}
            if(c.getResponseCode()!=200)throw new IOException();
            JSONArray matches=new JSONObject(new String(Drive.read(c.getInputStream(),1<<20),UTF_8)).getJSONObject("data").getJSONObject("Page").getJSONArray("media");
            JSONArray items=new JSONArray();
            for(int j=0;j<matches.length()&&items.length()<6;j++){
                JSONObject m=matches.getJSONObject(j), names=m.getJSONObject("title");
                boolean novel="NOVEL".equals(m.optString("format"));
                if(!video && kind.equals("Mangá")==novel)continue;
                String title=names.optString("native","");
                if(title.isEmpty()||title.equals("null"))title=names.optString("romaji","");
                if(title.isEmpty())continue;
                JSONObject row=new JSONObject().put("title",title).put("alt",names.optString("romaji",""))
                    .put("provider","AniList").put("key","anilist:"+m.getInt("id")).put("kind",video?"Anime":novel?"Novel":"Mangá")
                    .put("format",m.optString("format")).put("year",m.getJSONObject("startDate").opt("year"))
                    .put("cover",m.getJSONObject("coverImage").optString("large","")).put("mal",m.opt("idMal"))
                    .put("synopsis",m.optString("description","").replaceAll("<[^>]*>",""));
                for(String field:new String[]{"genres","episodes","chapters","volumes"}) if(!m.isNull(field))row.put(field,m.get(field));
                items.put(row);
            }
            return items;
        }finally{c.disconnect();}
    }

    static byte[] poster(String url,File cache) throws Exception {
        if(url==null||url.length()>400||!url.matches("https://(?:s4?\\.anilist\\.co|image\\.tmdb\\.org/t/p/w500|static\\.tvmaze\\.com/uploads/images)/[-a-zA-Z0-9._/]+\\.(?:jpe?g|png|webp)")) throw new IOException();
        byte[] digest=java.security.MessageDigest.getInstance("SHA-256").digest(url.getBytes(UTF_8));
        File entry=new File(cache,"catalog-"+new java.math.BigInteger(1,digest).toString(16));
        if(entry.isFile())return Drive.read(new FileInputStream(entry),4000000);
        HttpsURLConnection c=Drive.connect(url);
        try{
            c.setReadTimeout(12000);
            if(c.getResponseCode()!=200||!c.getContentType().startsWith("image/"))throw new IOException();
            byte[] img=Drive.read(c.getInputStream(),4000000);
            File tmp=File.createTempFile("cover",null,cache);
            try{
                try(FileOutputStream out=new FileOutputStream(tmp)){out.write(img);}
                tmp.renameTo(entry);
            }finally{tmp.delete();}
            return img;
        }finally{c.disconnect();}
    }
}
