package local.nagi.immersao;

import android.graphics.Bitmap;
import android.media.MediaMetadataRetriever;
import android.os.Build;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import org.json.JSONObject;

/** Decode one frame of the private video track, without player overlays. */
final class VideoFrame {
    static String read(Main app, JSONObject p) throws Exception {
        String name = p.getString("src");
        File home = app.current;
        double time = p.getDouble("time");
        if (app.moving.get() || !name.matches(Main.MEDIA) || !(time >= 0 && time < 10000000))
            throw new IOException("Fonte indisponível.");
        MediaMetadataRetriever decoder = new MediaMetadataRetriever();
        Bitmap frame = null;
        try {
            decoder.setDataSource(new File(home, name).getPath());
            long length = Long.parseLong(decoder.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION));
            long us = Math.min((length - 1) * 1000, Math.round(time * 1000000));
            if (us < 0) throw new IOException("Duração inválida.");
            if (Build.VERSION.SDK_INT >= 27) {
                frame = decoder.getScaledFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST, 1280, 1280);
            } else {
                long w = Long.parseLong(decoder.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH));
                long h = Long.parseLong(decoder.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT));
                if (w*h > 8400000) throw new IOException("Vídeo grande demais para a prévia.");
                frame = decoder.getFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST);
                if (frame != null && Math.max(w,h)>1280) {
                    float scale = 1280f/Math.max(frame.getWidth(),frame.getHeight());
                    Bitmap small = Bitmap.createScaledBitmap(frame, Math.max(1,Math.round(frame.getWidth()*scale)),
                        Math.max(1,Math.round(frame.getHeight()*scale)),true);
                    if (small != frame) frame.recycle();
                    frame = small;
                }
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            if (frame == null || !frame.compress(Bitmap.CompressFormat.JPEG,93,out)
                    || app.moving.get() || app.current != home) throw new IOException("Quadro indisponível.");
            return "data:image/jpeg;base64,"+Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        } finally {
            if (frame != null) frame.recycle();
            decoder.release();
        }
    }
}
