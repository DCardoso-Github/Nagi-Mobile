package local.nagi.immersao;

import java.io.IOException;
import java.net.URLEncoder;
import javax.net.ssl.HttpsURLConnection;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

/** Only public, allowlisted catalogue endpoints. No filenames or media. */
final class FilmCatalog {
    private static final String TMDB="https://api.themoviedb.org/3/";
    private static final String TV="https://api.tvmaze.com/";
    private static final Pattern IMDB=Pattern.compile("^(?:https://(?:www\\.)?imdb\\.com/title/)?(tt[0-9]{7,10})(?:[/?#].*)?$");

    private static String get(String path,String token)throws Exception{
        HttpsURLConnection c=Drive.connect(path);
        try{
            c.setReadTimeout(14000);
            if(token!=null){
                if(!path.startsWith(TMDB))throw new IOException();
                c.setRequestProperty("Authorization","Bearer "+token);
            }
            int code=c.getResponseCode();
            if(code==401||code==403)throw new IOException("Nagi · Token recusado pelo TMDB.");
            if(code!=200)throw new IOException("Nagi · O catálogo não respondeu. Tente novamente.");
            return new String(Drive.read(c.getInputStream(),4<<20),UTF_8);
        }finally{c.disconnect();}
    }

    static void validate(String token)throws Exception{
        if(!token.matches("[a-zA-Z0-9._~+/=-]{24,8192}") ||
           !new JSONObject(get(TMDB+"authentication",token)).optBoolean("success"))
            throw new IOException("Nagi · Confira o token de leitura do TMDB.");
    }
    private static String value(JSONObject data,String key){
        return data==null||data.isNull(key)?"":data.optString(key,"");
    }
    private static String year(String date){return date.length()>=4?date.substring(0,4):"";}
    static JSONArray tmdbResults(JSONObject doc)throws Exception{
        JSONArray out=new JSONArray();
        for(String field:new String[]{"results","movie_results","tv_results"}){
            JSONArray rows=doc.optJSONArray(field);
            if(rows==null)continue;
            for(int j=0;j<rows.length()&&out.length()<12;j++){
                JSONObject row=rows.getJSONObject(j);
                String type=field.equals("results")?value(row,"media_type"):field.substring(0,field.indexOf('_'));
                if(!type.equals("tv")&&!type.equals("movie"))continue;
                boolean tv=type.equals("tv");
                String key=tv?"name":"title";
                String title=value(row,"original_"+key), alt=value(row,key);
                if(title.isEmpty())title=alt;
                if(title.isEmpty())continue;
                String img=value(row,"poster_path");
                out.put(new JSONObject().put("key","tmdb:"+type+":"+row.getLong("id")).put("provider","TMDB")
                    .put("kind",tv?"Série":"Filme").put("title",title).put("alt",alt.equals(title)?"":alt)
                    .put("year",year(value(row,tv?"first_air_date":"release_date")))
                    .put("cover",img.matches("/[a-zA-Z0-9_-]+\\.jpg")?"https://image.tmdb.org/t/p/w500"+img:"")
                    .put("synopsis",value(row,"overview")).put("score",row.opt("vote_average")));
            }
        }
        return out;
    }
    private static JSONObject tvRow(JSONObject row)throws Exception{
        return new JSONObject().put("key","tvmaze:"+row.getLong("id")).put("provider","TVmaze")
            .put("title",row.getString("name")).put("kind","Série").put("year",year(value(row,"premiered")))
            .put("genres",row.opt("genres")).put("imdb",value(row.optJSONObject("externals"),"imdb"))
            .put("cover",value(row.optJSONObject("image"),"medium")).put("format",value(row,"type"))
            .put("synopsis",value(row,"summary").replaceAll("<[^>]*>",""));
    }

    static JSONArray search(String provider,String text,String token)throws Exception{
        if(text==null||text.trim().isEmpty()||text.length()>120)throw new IOException();
        String q=URLEncoder.encode(text.trim(),"UTF-8");
        Matcher m=IMDB.matcher(text.trim());
        String id=m.matches()?m.group(1):"";
        if("tmdb".equals(provider)){
            if(token==null)throw new IOException();
            String path=id.isEmpty()?"search/multi?query="+q+"&include_adult=false":"find/"+id+"?external_source=imdb_id";
            return tmdbResults(new JSONObject(get(TMDB+path+"&language=pt-BR",token)));
        }
        if(!"tvmaze".equals(provider))throw new IOException();
        JSONArray items=new JSONArray();
        if(!id.isEmpty()){
            HttpsURLConnection c=Drive.connect(TV+"lookup/shows?imdb="+id);
            try{
                if(c.getResponseCode()==404)return items;
                String location=c.getHeaderField("Location");
                if(location==null||!location.matches("https://api\\.tvmaze\\.com/shows/[0-9]+"))throw new IOException();
                return items.put(tvRow(new JSONObject(get(location,null))));
            }finally{c.disconnect();}
        }
        JSONArray rows=new JSONArray(get(TV+"search/shows?q="+q,null));
        for(int i=0;i<rows.length()&&i<12;i++)items.put(tvRow(rows.getJSONObject(i).getJSONObject("show")));
        return items;
    }
}
