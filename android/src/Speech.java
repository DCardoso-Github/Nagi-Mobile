package local.nagi.immersao;

import android.speech.tts.TextToSpeech;
import java.util.Locale;

final class Speech {
    private final Main app;
    private TextToSpeech tts;
    private String pending;
    private float speed;
    private boolean ready;
    Speech(Main main){app=main;}
    void read(String text,float rate){
        if(text==null||text.trim().isEmpty()||text.length()>4000)return;
        pending=text;speed=Math.max(.5f,Math.min(2f,rate));
        if(tts==null)tts=new TextToSpeech(app,code->app.runOnUiThread(()->{
            if(tts==null)return;
            ready=code==TextToSpeech.SUCCESS && tts.setLanguage(Locale.JAPAN)>=0;
            if(ready)play();
            else{close();app.web.evaluateJavascript("voiceUnavailable()",null);}
        }));
        else if(ready)play();
    }
    private void play(){
        if(pending==null)return;
        tts.setSpeechRate(speed);
        if(tts.speak(pending,TextToSpeech.QUEUE_FLUSH,null,"nagi")==TextToSpeech.ERROR)
            app.web.evaluateJavascript("voiceUnavailable()",null);
        pending=null;
    }
    void stop(){pending=null;if(tts!=null)tts.stop();}
    void close(){stop();ready=false;if(tts!=null)tts.shutdown();tts=null;}
}
