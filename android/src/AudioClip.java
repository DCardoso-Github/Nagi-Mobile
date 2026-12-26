package local.nagi.immersao;

import android.media.*;
import android.os.SystemClock;
import java.io.*;
import java.nio.*;
import org.json.JSONObject;

/** Decode only the selected interval. Keep timestamps relative to the source,
 * then encode a self-contained mono AAC-LC file without playing the book. */
final class AudioClip {
    private static final int EOS=MediaCodec.BUFFER_FLAG_END_OF_STREAM;
    private static final int WAIT=10000;
    private static final long SECOND=1000000L;

    static String create(Main app,JSONObject p)throws IOException{
        File tmp=null;
        try{
            String src=p.getString("src");
            if(!src.matches(Main.MEDIA)||app.moving.get())throw new IOException();
            File home=app.current;
            double from,to;
            if(p.optBoolean("whole",false)){
                MediaMetadataRetriever reader=new MediaMetadataRetriever();
                try{
                    reader.setDataSource(new File(home,src).getPath());
                    from=0;
                    to=Long.parseLong(reader.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION))/1000.0;
                }finally{reader.release();}
            }else{
                from=p.getDouble("start");to=p.getDouble("end");
            }
            if(!(from>=0 && from<to && to-from<=120 && to<10000000))throw new IOException();
            AudioClip clip=new AudioClip();
            clip.selected=p.optInt("track",0);
            clip.enhance=p.optBoolean("enhance",false);
            clip.decode(new File(home,src),Math.round(from*SECOND),Math.round(to*SECOND),null);
            if(clip.enhance)clip.peak=new Dialogue().process(clip.pcm,clip.side,clip.frames,clip.rate);
            tmp=File.createTempFile("nagi-",".m4a",home);
            clip.encode(tmp,!p.optBoolean("whole",false) && !(p.optBoolean("preview") && p.optBoolean("analysis")));
            if(tmp.length()<64||home!=app.current||app.moving.get())throw new IOException();
            // Preview the actual AAC output, including speech enhancement.
            // The temporary file is discarded in finally, even on cancellation.
            if(p.optBoolean("preview",false)){
                if(tmp.length()>2500000)throw new IOException();
                byte[] bytes=new byte[(int)tmp.length()];
                try(DataInputStream in=new DataInputStream(new FileInputStream(tmp))){
                    in.readFully(bytes);
                }
                return "data:audio/mp4;base64,"+android.util.Base64.encodeToString(bytes,android.util.Base64.NO_WRAP);
            }
            String dest=Main.mediaName(home,p.getString("title"),"m4a");
            if(!tmp.renameTo(new File(home,dest)))throw new IOException();
            return dest;
        }catch(Exception ex){
            throw new IOException("Nagi · Não foi possível recortar o áudio desta faixa. Confira os tempos e o formato da mídia.",ex);
        }finally{if(tmp!=null&&tmp.exists())tmp.delete();}
    }

    private int rate, frames, peak;
    private short[] pcm,side;
    private boolean enhance;
    static int[] analyze(File file)throws IOException{
        SpeechLevels levels=new SpeechLevels();
        new AudioClip().decode(file,0,21600L*SECOND,levels);
        return levels.result();
    }
    private int selected;
    private void decode(File file,long from,long to,SpeechLevels levels)throws IOException{
        MediaExtractor source=new MediaExtractor();
        MediaCodec codec=null;
        try{
            source.setDataSource(file.getAbsolutePath());
            MediaFormat track=null;
            for(int i=0;i<source.getTrackCount();i++){
                MediaFormat f=source.getTrackFormat(i);
                if(f.getString(MediaFormat.KEY_MIME).startsWith("audio/")){
                    if(selected-->0)continue;
                    source.selectTrack(i); track=f; break;
                }
            }
            if(track==null)throw new IOException();
            source.seekTo(Math.max(0,from-200000),MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            codec=MediaCodec.createDecoderByType(track.getString(MediaFormat.KEY_MIME));
            codec.configure(track,null,null,0);codec.start();
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            long deadline=SystemClock.elapsedRealtime()+60000;
            boolean end=false;
            for(;;){
                if(Thread.currentThread().isInterrupted()||SystemClock.elapsedRealtime()>deadline)throw new IOException();
                int input=end?-1:codec.dequeueInputBuffer(WAIT);
                if(input>=0){
                    long t=source.getSampleTime();
                    int n=t<0||t>=to?-1:source.readSampleData(codec.getInputBuffer(input),0);
                    end=n<0;
                    codec.queueInputBuffer(input,0,Math.max(0,n),Math.max(0,t),end?EOS:0);
                    if(!end)source.advance();
                }
                int out=codec.dequeueOutputBuffer(info,WAIT);
                if(out<0)continue;
                if(info.size>0){
                    MediaFormat f=codec.getOutputFormat(out);
                    int hz=f.getInteger(MediaFormat.KEY_SAMPLE_RATE),channels=f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    if(hz<8000||hz>(levels==null?48000:96000)||channels<1||channels>8||(rate!=0&&hz!=rate)||
                       (f.containsKey(MediaFormat.KEY_PCM_ENCODING)&&f.getInteger(MediaFormat.KEY_PCM_ENCODING)!=AudioFormat.ENCODING_PCM_16BIT))throw new IOException();
                    rate=hz;
                    if(levels==null&&pcm==null)pcm=new short[(int)((to-from)*rate/SECOND)+1];
                    if(enhance&&channels==2&&side==null)side=new short[pcm.length];
                    boolean center=enhance && channels>=3 && f.containsKey(MediaFormat.KEY_CHANNEL_MASK)
                        && (f.getInteger(MediaFormat.KEY_CHANNEL_MASK)&AudioFormat.CHANNEL_OUT_FRONT_CENTER)!=0
                        && (f.getInteger(MediaFormat.KEY_CHANNEL_MASK)&AudioFormat.CHANNEL_OUT_STEREO)==AudioFormat.CHANNEL_OUT_STEREO;
                    ByteBuffer b=codec.getOutputBuffer(out).order(ByteOrder.LITTLE_ENDIAN);
                    b.position(info.offset);b.limit(info.offset+info.size);
                    int base=(int)Math.round((info.presentationTimeUs-from)*rate/1e6);
                    if(levels!=null)deadline=SystemClock.elapsedRealtime()+60000;
                    for(int i=0;i<info.size/(channels*2);i++){
                        int left=b.getShort(),right=channels>1?b.getShort():0,sum=left+right,dialogue=0;
                        for(int c=2;c<channels;c++){
                            short value=b.getShort();
                            sum+=value;
                            if(c==2)dialogue=value;
                        }
                        int k=base+i;
                        if(levels!=null){levels.accept(k,rate,sum/channels);continue;}
                        if(k<0||k>=pcm.length)continue;
                        if(side!=null && channels==2)side[k]=(short)((left-right)/2);
                        pcm[k]=(short)(center?(9*dialogue+sum/channels)/10:sum/channels);
                        peak=Math.max(peak,Math.abs((int)pcm[k]));
                        frames=Math.max(frames,k+1);
                    }
                }
                codec.releaseOutputBuffer(out,false);
                if((info.flags&EOS)!=0)break;
            }
            if(levels==null&&(frames==0||pcm.length-frames>rate/5))throw new IOException();
        }finally{source.release();if(codec!=null)codec.release();}
    }

    private void encode(File file,boolean pad)throws IOException{
        MediaFormat fmt=MediaFormat.createAudioFormat(MediaFormat.MIMETYPE_AUDIO_AAC,rate,1);
        fmt.setInteger(MediaFormat.KEY_AAC_PROFILE,MediaCodecInfo.CodecProfileLevel.AACObjectLC);
        fmt.setInteger(MediaFormat.KEY_BIT_RATE,Math.min(96000,rate*3));
        MediaCodec encoder=MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_AUDIO_AAC);
        MediaMuxer mux=null;
        try{
            mux=new MediaMuxer(file.getPath(),MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            encoder.configure(fmt,null,null,MediaCodec.CONFIGURE_FLAG_ENCODE);encoder.start();
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            int lead=pad?rate/20:0, total=lead+frames+(pad?rate/10:0), fade=rate/200, sent=0, track=-1;
            double gain=peak<64?1:Math.min(6.0,27852.0/peak);
            boolean end=false;
            long deadline=SystemClock.elapsedRealtime()+60000;
            for(;;){
                if(SystemClock.elapsedRealtime()>deadline)throw new IOException();
                int input=end?-1:encoder.dequeueInputBuffer(WAIT);
                if(input>=0){
                    ByteBuffer buf=encoder.getInputBuffer(input).order(ByteOrder.LITTLE_ENDIAN);
                    buf.clear();
                    int n=Math.min(Math.min(1024,buf.remaining()/2),total-sent);
                    for(int j=0;j<n;j++){
                        int i=sent+j-lead;
                        double edge=Math.min(1.0,Math.min(i,frames-1-i)/(double)fade);
                        buf.putShort(i<0||i>=frames?(short)0:(short)Math.round(pcm[i]*gain*edge));
                    }
                    end=n==0;
                    encoder.queueInputBuffer(input,0,n*2,sent*SECOND/rate,end?EOS:0);
                    sent+=n;
                }
                int out=encoder.dequeueOutputBuffer(info,WAIT);
                if(out==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){track=mux.addTrack(encoder.getOutputFormat());mux.start();}
                if(out<0)continue;
                if(info.size>0&&(info.flags&MediaCodec.BUFFER_FLAG_CODEC_CONFIG)==0)
                    mux.writeSampleData(track,encoder.getOutputBuffer(out),info);
                encoder.releaseOutputBuffer(out,false);
                if((info.flags&EOS)!=0)break;
            }
            mux.stop();
        }finally{encoder.release();if(mux!=null)mux.release();}
    }
}
