package local.nagi.immersao;

import static org.junit.Assert.*;
import java.io.*;
import java.util.Arrays;
import org.junit.Test;

public class SubtitleAudioTest {
    @Test public void preserveTimestampGap() {
        SpeechLevels levels=new SpeechLevels();
        for(int k=48000;k<96000;k++) levels.accept(k,48000,(int)(9000*Math.sin(k*.11)));
        int[] data=levels.result();
        assertEquals(50,data.length);
        assertEquals(0,data[24]);
        assertTrue(data[25]>60);
    }

    private double amplitude(short[] data,int hz) {
        double x=0,y=0;
        for(int i=0;i<data.length;i++) {
            double a=2*Math.PI*i*hz/48000;
            x+=data[i]*Math.cos(a);
            y+=data[i]*Math.sin(a);
        }
        return Math.hypot(x,y);
    }
    @Test public void voiceAgainstSideMusic() {
        short[] pcm=new short[96000], side=new short[96000];
        for(int k=0;k<pcm.length;k++){
            side[k]=(short)(4000*Math.sin(2*Math.PI*k*400/48000));
            pcm[k]=(short)(side[k]+4000*Math.sin(2*Math.PI*k*1200/48000));
        }
        int peak=new Dialogue().process(pcm,side,pcm.length,48000);
        double db=20*Math.log10(amplitude(pcm,1200)/amplitude(pcm,400));
        System.out.println("Dialogue test: "+db+" dB");
        assertTrue(db>6);
        assertTrue(peak>1500 && peak<16000);
        Arrays.fill(pcm,(short)0);
        pcm[48000]=12000;
        new Dialogue().process(pcm,null,pcm.length,48000);
        assertTrue(pcm[48000]>5000);
    }

    @Test public void embeddedTrackAndDuration() throws Exception {
        // Segment with track #3 and a subtitle block at 1.5 s, lasting 2 s.
        byte[] data={(byte)0x18,0x53,(byte)0x80,0x67,(byte)0xff,
            0x16,0x54,(byte)0xae,0x6b,(byte)0x88,(byte)0xae,(byte)0x86,(byte)0xd7,(byte)0x81,3,(byte)0x83,(byte)0x81,17,
            0x1f,0x43,(byte)0xb6,0x75,(byte)0x90,(byte)0xe7,(byte)0x82,3,(byte)0xe8,
            (byte)0xa0,(byte)0x8a,(byte)0xa1,(byte)0x84,(byte)0x83,1,(byte)0xf4,0,(byte)0x9b,(byte)0x82,7,(byte)0xd0};
        File file=File.createTempFile("timing",".mkv");
        try {
            try(FileOutputStream out=new FileOutputStream(file)){out.write(data);}
            int[] seen={0,0};
            MatroskaTiming.Output sink=new MatroskaTiming.Output(){
                public void track(int i,String lang,String codec){assertEquals(3,i);seen[0]++;}
                public void span(double start,double end){assertEquals(1.5,start,.001);assertEquals(3.5,end,.001);seen[1]++;}
            };
            MatroskaTiming.read(file,-2,sink);
            MatroskaTiming.read(file,3,sink);
            MatroskaTiming.read(file,2,sink);
            assertArrayEquals(new int[]{1,1},seen);
        } finally { file.delete(); }
    }
}
