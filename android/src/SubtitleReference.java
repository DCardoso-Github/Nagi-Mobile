package local.nagi.immersao;

import android.media.MediaExtractor;
import android.media.MediaFormat;
import java.io.*;
import java.nio.ByteBuffer;
import java.util.Locale;
import org.json.*;

final class SubtitleReference {
    private final Main app;
    private volatile Thread job;
    SubtitleReference(Main app){ this.app = app; }

    synchronized void cancel() {
        if(job != null) job.interrupt();
        job = null;
    }

    // -2 lists tracks, -1 analyzes audio. Nonnegative IDs identify a text track.
    synchronized void start(String src, int track, int ticket) {
        cancel();
        final File root = app.current;
        job = new Thread(() -> {
            Thread owner = Thread.currentThread();
            JSONObject result = new JSONObject();
            try {
                if(src == null || !src.matches(Main.MEDIA) || app.moving.get()) throw new IOException();
                File file = new File(root, src);
                if(!file.isFile()) throw new IOException();
                if(track == -1) {
                    int[] levels = AudioClip.analyze(file);
                    if(levels.length == 0) throw new IOException();
                    result.put("levels",new JSONArray(levels));
                } else {
                    if(track < -2) throw new IOException();
                    boolean mkv = file.getName().toLowerCase(Locale.ROOT).matches(".*\\.(mkv|webm)");
                    JSONArray list = mkv ? matroska(file,track) : embedded(file,track);
                    result.put(track == -2 ? "tracks" : "spans",list);
                }
                if(app.current != root) throw new IOException();
            } catch(Exception e) {
                try { result.put("error", track == -1 ? "Não foi possível decodificar o áudio. Tente uma legenda de referência."
                    : "Faixa indisponível. Escolha outro arquivo de legenda."); } catch(JSONException ignored) {}
            }
            String reply = "window.subtitleReply("+ticket+","+result+")";
            app.runOnUiThread(() -> {
                if(job == owner && !app.isDestroyed()) {
                    job = null;
                    app.web.evaluateJavascript(reply,null);
                }
            });
        },"Nagi-Subtitle");
        job.start();
    }

    private static JSONArray matroska(File file,int track)throws Exception {
        JSONArray list = new JSONArray();
        MatroskaTiming.read(file,track,new MatroskaTiming.Output(){
            public void track(int index,String language,String codec)throws Exception {
                list.put(new JSONObject().put("id",index).put("language",language).put("codec",codec));
            }
            public void span(double start,double end)throws Exception {
                list.put(new JSONArray().put(start).put(end));
            }
        });
        return list;
    }

    private static boolean text(String mime) {
        return mime != null && (mime.startsWith("text/") || mime.matches("application/(x-quicktime-tx3g|x-subrip|ttml\\+xml|x-mp4-vtt)"));
    }

    private static JSONArray embedded(File file,int track)throws Exception {
        MediaExtractor ex = new MediaExtractor();
        JSONArray list = new JSONArray();
        try {
            ex.setDataSource(file.getAbsolutePath());
            if(track == -2) {
                for(int i=0; i<ex.getTrackCount(); i++) {
                    MediaFormat f=ex.getTrackFormat(i);
                    String mime=f.getString(MediaFormat.KEY_MIME);
                    if(!text(mime)) continue;
                    list.put(new JSONObject().put("id",i).put("language",f.getString(MediaFormat.KEY_LANGUAGE))
                        .put("codec",mime.substring(mime.indexOf('/')+1)));
                }
                return list;
            }
            String mime=ex.getTrackFormat(track).getString(MediaFormat.KEY_MIME);
            if(!text(mime)) throw new IOException();
            ex.selectTrack(track);
            ByteBuffer data=ByteBuffer.allocate(256*1024);
            for(int i=0; i<100000 && ex.getSampleTime()>=0; i++){
                if(Thread.interrupted()) throw new InterruptedIOException();
                long start=ex.getSampleTime();
                data.clear();
                int n=ex.readSampleData(data,0);
                if(n<0) break;
                boolean empty=n==0 || (mime.endsWith("tx3g") && (n<2 || data.getShort(0)==0))
                    || (mime.contains("vtt") && n>=8 && data.getInt(4)==0x76747465);
                boolean more=ex.advance();
                long end=more?ex.getSampleTime():-1;
                if(!empty){
                    double s=start/1e6;
                    double e=end>start && end-start<=8000000 ? end/1e6 : s+2;
                    list.put(new JSONArray().put(s).put(e));
                }
                if(!more) break;
            }
            return list;
        } finally { ex.release(); }
    }
}
