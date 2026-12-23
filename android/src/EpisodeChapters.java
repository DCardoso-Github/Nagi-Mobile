package local.nagi.immersao;

import android.media.MediaMetadataRetriever;
import java.io.*;
import java.util.Locale;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;
import static java.nio.charset.StandardCharsets.UTF_8;

final class EpisodeChapters {
    static JSONObject inspect(Main app,JSONObject data)throws Exception{
        String src=data.getString("src");
        if(!src.matches(Main.MEDIA) || app.moving.get())throw new IOException();
        File file=new File(app.current,src);
        if(!file.isFile())throw new IOException();
        double duration=0;
        MediaMetadataRetriever retriever=new MediaMetadataRetriever();
        try{
            retriever.setDataSource(file.getAbsolutePath());
            String ms=retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if(ms!=null)duration=Long.parseLong(ms)/1000.0;
        }catch(RuntimeException ignored){
            // The container can still have readable, explicitly timed chapters.
        }finally{retriever.release();}
        JSONArray chapters=new JSONArray();
        MatroskaTiming.Chapter add=(from,to,title)->chapters.put(new JSONObject()
            .put("start_time",from).put("end_time",to).put("tags",new JSONObject().put("title",title)));
        String format=src.toLowerCase(Locale.ROOT);
        try{
            if(format.endsWith(".mkv") || format.endsWith(".webm"))MatroskaTiming.chapters(file,add);
            if(format.endsWith(".mp4") || format.endsWith(".m4v") || format.endsWith(".mov"))Mp4Chapters.read(file,add);
        }catch(IOException error){
            if(duration<=0)throw error;
            return new JSONObject().put("duration",duration).put("chapters",new JSONArray());
        }
        if(duration<=0 && chapters.length()==0)throw new IOException();
        return new JSONObject().put("duration",duration).put("chapters",chapters);
    }
    static JSONObject lookup(Main app, JSONObject data)throws Exception{
        if(!app.getSharedPreferences("picker",0).getBoolean("catalogue",true))throw new IOException();
        int mal=data.getInt("mal"),ep=data.getInt("episode");
        double duration=data.getDouble("duration");
        if(mal<=0 || ep<=0 || !(duration>0 && duration<=86400))throw new IOException();
        HttpsURLConnection c=Drive.connect(String.format(Locale.US,
            "https://api.aniskip.com/v2/skip-times/%d/%d?types=op&types=ed&episodeLength=%.3f",mal,ep,duration));
        try{
            c.setConnectTimeout(6000);
            c.setReadTimeout(10000);
            int code=c.getResponseCode();
            if(code==404)return new JSONObject().put("found",false).put("results",new JSONArray());
            if(code!=200)throw new IOException();
            return new JSONObject(new String(Drive.read(c.getInputStream(),256<<10),UTF_8));
        }finally{c.disconnect();}
    }
}
