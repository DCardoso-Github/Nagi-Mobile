package local.nagi.immersao;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/** One bounded, on-device recognition at a time. All boxes use page-relative coordinates. */
final class PageText {
    private static final AtomicBoolean busy=new AtomicBoolean();
    private static void result(Main app,int ticket,JSONArray data){
        app.runOnUiThread(()->{
            if(!app.isDestroyed())app.web.evaluateJavascript("window.bubblesDone?.("+ticket+","+data+")",null);
        });
    }
    static void run(Main app,String jpeg,int ticket){
        if(jpeg==null||jpeg.length()>12000000||!busy.compareAndSet(false,true)){
            result(app,ticket,null);return;
        }
        new Thread(()->{
            Bitmap page=null;
            try(TextRecognizer recognizer=TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build())){
                byte[] bytes=Base64.decode(jpeg,Base64.DEFAULT);
                BitmapFactory.Options bounds=new BitmapFactory.Options();
                bounds.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,bounds);
                double w=bounds.outWidth,h=bounds.outHeight;
                if(w<1||h<1||w>2048||h>2048)throw new IllegalArgumentException();
                page=BitmapFactory.decodeByteArray(bytes,0,bytes.length);
                Text text=Tasks.await(recognizer.process(InputImage.fromBitmap(page,0)),45,TimeUnit.SECONDS);
                JSONArray out=new JSONArray();
                for(Text.TextBlock block:text.getTextBlocks()){
                    Rect r=block.getBoundingBox();
                    if(r==null||!r.intersect(0,0,(int)w,(int)h))continue;
                    out.put(new JSONObject().put("text",block.getText())
                        .put("box",new JSONArray().put(r.left/w).put(r.top/h).put(r.right/w).put(r.bottom/h)));
                }
                result(app,ticket,out);
            }catch(Exception e){result(app,ticket,null);}
            finally{if(page!=null)page.recycle();busy.set(false);}
        },"Nagi-OCR").start();
    }
}
